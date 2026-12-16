import { createServer } from "node:http";
import { createClient } from "redis";
import { type Address, isAddress, isAddressEqual, zeroAddress } from "viem";
import { fieldnet } from "./config.js";
import type { Providers } from "./rpc.js";
import type { Store } from "./store.js";
import type { Status } from "./types.js";

export function metrics(status: Status) {
  const samples: string[] = [];
  const seconds = (value: number | null) => (value === null ? Number.NaN : value / 1000);
  function gauge(name: string, help: string, value: number | number[]) {
    const key = `relayloom_${name}`;
    samples.push(`# HELP ${key} ${help}`, `# TYPE ${key} gauge`);
    if (typeof value === "number") samples.push(`${key} ${value}`);
    else
      value.forEach((v, i) => {
        samples.push(`${key}{provider="${i + 1}"} ${v}`);
      });
  }
  gauge("indexed_block", "Last block covered by the scanner.", status.head);
  gauge("workers", "Workers within their expected heartbeat window.", status.workers);
  gauge("queued_jobs", "Scheduled, waiting, simulating and retrying jobs.", status.queued);
  gauge("pending_jobs", "Signed, submitted and reconciling jobs.", status.pending);
  gauge("dead_jobs", "Jobs requiring operator intervention.", status.dead);
  gauge("retries", "Attempts beyond the first per job, summed over retained jobs.", status.retries);
  gauge(
    "preparation_seconds",
    "Mean duration of the most recent signed preparation for each job.",
    seconds(status.latencyMs),
  );
  gauge(
    "provider_up",
    "Most recent provider availability result.",
    status.providers.map((p) => Number(p.ok)),
  );
  gauge(
    "provider_seconds",
    "Most recent provider probe duration.",
    status.providers.map((p) => seconds(p.latencyMs)),
  );
  return `${samples.join("\n")}\n`;
}

export function api(
  store: Store,
  rpc: Providers,
  progress: { head: number; tick: number; heartbeatMs?: number },
  owners: readonly Address[] = [],
  open = false,
) {
  const cache = process.env.REDIS_URL
    ? createClient({
        url: process.env.REDIS_URL,
        disableOfflineQueue: true,
        commandsQueueMaxLength: 50,
        socket: { connectTimeout: 1000, socketTimeout: 2000 },
      })
    : undefined;
  if (cache) {
    cache.on("error", () => {});
    void cache.connect().catch(() => undefined);
  }
  const key = `relayloom:metrics:${store.scope}`;
  const server = createServer(async (req, res) => {
    res.setHeader("content-type", "application/json");
    res.setHeader("cache-control", "no-store");
    const local = rpc.deployment.chainId === 31338;
    if (local) res.setHeader("access-control-allow-origin", "*");
    res.setHeader("x-content-type-options", "nosniff");
    const error = (status: number, message: string) => {
      res.statusCode = status;
      res.end(JSON.stringify({ error: message }));
    };
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (req.method !== "GET") return error(405, "GET only");
      const owner = url.searchParams.get("owner");
      if (owner !== null && !isAddress(owner)) return error(400, "Invalid owner");
      if (!["/health", "/metrics", "/v1/status"].includes(url.pathname))
        return error(404, "Unknown resource");
      if (!local && url.pathname === "/v1/status" && url.searchParams.getAll("owner").length !== 1)
        return error(400, "A single owner is required");
      const healthy =
        progress.tick > Date.now() - (progress.heartbeatMs ?? 30000) && rpc.providers.some((p) => p.ok);
      if (url.pathname === "/health") {
        if (!healthy) return error(503, "Worker behind or provider unavailable");
        await store.pool.query("select 1");
        res.end(JSON.stringify({ ok: true, head: progress.head, cache: cache?.isReady ?? false }));
        return;
      }
      const scrape = url.pathname === "/metrics";
      if (scrape && cache?.isReady) {
        const cached = await cache.get(key).catch(() => null);
        if (cached) {
          res.setHeader("content-type", "text/plain; version=0.0.4");
          res.end(cached);
          return;
        }
      }
      const { chainId, executor } = rpc.deployment;
      const status: Status = {
        chainId,
        executor,
        sponsored:
          owner !== null &&
          owner !== zeroAddress &&
          (owners.length
            ? owners.some((address) => isAddressEqual(address, owner))
            : local || (open && chainId === fieldnet)) &&
          (await store.canSponsor()),
        head: progress.head,
        providers: rpc.providers,
        ...(await store.status(progress.head, owner ?? undefined)),
      };
      if (scrape) {
        const text = metrics(status);
        if (cache?.isReady) void cache.set(key, text, { EX: 2 }).catch(() => undefined);
        res.setHeader("content-type", "text/plain; version=0.0.4");
        res.end(text);
      } else res.end(JSON.stringify(status));
    } catch {
      error(503, "Storage temporarily unavailable");
    }
  });
  server.on("close", () => {
    if (cache?.isOpen) cache.destroy();
  });
  return server;
}

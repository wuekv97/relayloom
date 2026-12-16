import { createServer } from "node:http";
import { createClient } from "redis";
import { isAddress } from "viem";
import type { Providers } from "./rpc.js";
import type { Store } from "./store.js";
import type { Status } from "./types.js";

export function metrics(status: Status) {
  const values = {
    indexed_block: status.head,
    workers: status.workers,
    queued_jobs: status.queued,
    pending_jobs: status.pending,
    dead_jobs: status.dead,
    retries: status.retries,
    preparation_ms: status.latencyMs ?? "NaN",
  };
  return `${[
    ...Object.entries(values).map(([k, v]) => `# TYPE relayloom_${k} gauge\nrelayloom_${k} ${v}`),
    ...status.providers.flatMap((p, i) => [
      `relayloom_provider_up{provider="${i + 1}"} ${Number(p.ok)}`,
      `relayloom_provider_ms{provider="${i + 1}"} ${p.latencyMs ?? "NaN"}`,
    ]),
  ].join("\n")}\n`;
}

export function api(store: Store, rpc: Providers, progress: { head: number; tick: number }) {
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
    res.setHeader("access-control-allow-origin", "*");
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
      const healthy = progress.tick > Date.now() - 30000 && rpc.providers.some((p) => p.ok);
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

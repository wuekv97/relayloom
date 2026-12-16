import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import type { Deployment } from "@relayloom/sdk";
import { type Address, type Hex, isAddress, isAddressEqual, zeroAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { api } from "./api.js";
import { scan } from "./indexer.js";
import { failure, Providers } from "./rpc.js";
import { database, Store } from "./store.js";
import { Worker } from "./worker.js";

function positive(input: string | undefined, value: number) {
  const n = Number(input ?? value);
  if (!Number.isSafeInteger(n) || n < 1) throw new Error("Expected positive integer");
  return n;
}
const env = process.env;
const d: Deployment = JSON.parse(
  readFileSync(env.MANIFEST ?? new URL("../../public/deployment.json", import.meta.url), "utf8"),
);
if (
  ![31338, 84532, 421614].includes(d.chainId) ||
  ![d.token, d.loom, d.executor].every((a) => isAddress(a) && a !== zeroAddress) ||
  !Number.isSafeInteger(d.fromBlock) ||
  d.fromBlock < 0
)
  throw new Error("Unsupported deployment");
const local = d.chainId === 31338;
const owners = (env.OWNER_ALLOWLIST ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean) as Address[];
if (owners.some((a) => !isAddress(a)) || (!local && !owners.length))
  throw new Error("Configure OWNER_ALLOWLIST");
const endpoints = env.RPC_URLS_FILE ? readFileSync(env.RPC_URLS_FILE, "utf8").trim() : env.RPC_URLS;
const urls = (endpoints || d.rpc).split(",").map((s) => s.trim());
for (const url of urls) {
  if (!URL.canParse(url)) throw new Error("Invalid RPC URL");
  const target = new URL(url);
  if (
    local ? !["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) : target.protocol !== "https:"
  )
    throw new Error("Use loopback for local RPC and HTTPS for testnets");
}
const key =
  env.EXECUTOR_KEY_FILE && !local ? readFileSync(env.EXECUTOR_KEY_FILE, "utf8").trim() : undefined;
if (!local && (!key || !/^0x[0-9a-fA-F]{64}$/.test(key) || env.ENABLE_TESTNET !== String(d.chainId)))
  throw new Error("Set EXECUTOR_KEY_FILE and ENABLE_TESTNET to the target chain ID");
const account = key ? privateKeyToAccount(key as Hex) : undefined;
if (account && !isAddressEqual(account.address, d.executor)) throw new Error("Executor mismatch");
const depth = positive(env.CONFIRMATIONS, local ? 2 : 24);
const interval = positive(env.POLL_MS, local ? 1000 : 3000);
const store = new Store(
  database(),
  `${d.chainId}:${d.loom.toLowerCase()}`,
  `${d.chainId}:${d.executor.toLowerCase()}`,
);
const rpc = new Providers(d, urls);
const worker = new Worker(store, rpc, {
  account,
  owners,
  maxFee: BigInt(positive(env.MAX_FEE_WEI, 20000000000)),
  maxGas: BigInt(positive(env.MAX_GAS, 2500000)),
  replaceSeconds: positive(env.REPLACE_SECONDS, 45),
});
const progress = { head: 0, tick: 0 };
const server = api(store, rpc, progress);
const log = (event: string, data: Record<string, unknown> = {}) =>
  console.info(
    JSON.stringify({
      at: new Date().toISOString(),
      event,
      instance: store.instance,
      ...data,
    }),
  );
let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    stopping = true;
  });
let migrated = false;
server.listen(positive(env.PORT, 8787), env.BIND ?? "127.0.0.1", () =>
  log("listening", { chain: d.chainId }),
);
while (!stopping) {
  try {
    if (!migrated) {
      await store.migrate();
      migrated = true;
    }
    await rpc.probe();
    const result = await rpc.run((chain) => scan({ chain, store, manifest: d, depth, owners }));
    progress.head = result.head;
    if (result.rewind) log("checkpoint_rewind", { head: result.head });
    if (result.behind) continue;
    await worker.monitor();
    const next = await store.lease(result.time);
    if (next) {
      log("leased", { id: next.id, slot: next.slot });
      await worker.work(next);
      await worker.monitor();
    }
    await store.heartbeat();
    progress.tick = Date.now();
  } catch (e) {
    log("cycle_failed", { reason: failure(e) });
  }
  await wait(interval);
}
server.close();
await store.pool.end();

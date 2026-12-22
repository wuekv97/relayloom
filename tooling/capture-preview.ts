// Run from the repo root after building the SDK and contracts.
// Every transaction here goes to a new disposable, loopback-only Anvil.
import assert from "node:assert/strict";
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { type Deployment, loomAbi, permissionId } from "@relayloom/sdk";
import { createPublicClient, getAddress, http, isAddressEqual, parseEventLogs } from "viem";
import type { Status } from "../engine/src/types";
import { type Capture, readVault, total } from "../src/snapshot";

const host = "127.0.0.1";
async function availablePort() {
  const server = createServer().listen(0, host);
  await once(server, "listening");
  const info = server.address();
  assert(info && typeof info !== "string");
  server.close();
  await once(server, "close");
  return String(info.port);
}

let cancelled = false;
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"])
  process.on(signal, () => {
    cancelled = true;
  });
async function ready<T>(child: ChildProcess, poll: () => Promise<T | undefined>) {
  for (let i = 0; i < 120; i++) {
    assert(!cancelled && child.exitCode === null && child.signalCode === null, "Capture interrupted");
    const result = await poll();
    if (result !== undefined) return result;
    await wait(200);
  }
  throw Error("Local snapshot timed out");
}
async function stop(child?: ChildProcess) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit");
  child.kill("SIGTERM");
  const cutoff = setTimeout(() => child.kill("SIGKILL"), 5000);
  await exited;
  clearTimeout(cutoff);
}

const root = mkdtempSync("/tmp/relayloom-preview.");
const manifest = join(root, "public/deployment.json");
// Do not inherit endpoints, deployment targets, key paths or DB configuration.
const env = { PATH: process.env.PATH, HOME: root, LC_ALL: "C", RELAYLOOM_DB_DIR: root };
const tsx = ["--import", import.meta.resolve("tsx")];
let node: ChildProcess | undefined;
let engine: ChildProcess | undefined;
async function capture(): Promise<Capture> {
  const port = await availablePort();
  const url = `http://${host}:${port}`;
  const client = createPublicClient({
    transport: http(url, { retryCount: 0, timeout: 1500 }),
    cacheTime: 0,
  });
  const arch = process.arch === "x64" ? "amd64" : process.arch;
  const binary = resolve(`node_modules/@foundry-rs/anvil-${process.platform}-${arch}/bin/anvil`);
  assert(existsSync(binary), "Install Anvil first");
  node = spawn(
    binary,
    [
      "--host",
      host,
      "--port",
      port,
      "--chain-id",
      "31338",
      "--block-time",
      "1",
      "--mixed-mining",
      "--silent",
      "--no-cors",
    ],
    { env, stdio: "ignore", cwd: root },
  );
  assert.equal(await ready(node, () => client.getChainId().catch(() => undefined)), 31338);
  mkdirSync(join(root, "contracts"));
  symlinkSync(resolve("contracts/out"), join(root, "contracts/out"), "dir");
  execFileSync(process.execPath, [...tsx, resolve("scripts/deploy.ts"), "local"], {
    cwd: root,
    env: { ...env, RELAYLOOM_RPC_PORT: port },
    timeout: 90000,
  });
  const d: Deployment = JSON.parse(readFileSync(manifest, "utf8"));
  const { rpc, ...deployment } = d;
  assert.equal(rpc, url);
  assert.equal(d.chainId, 31338);
  execFileSync("bash", ["engine/db.sh", "start"], { env });
  const api = await availablePort();
  engine = spawn(process.execPath, [...tsx, "engine/src/main.ts"], {
    env: { ...env, BIND: host, PORT: api, MANIFEST: manifest },
    stdio: ["ignore", "ignore", "inherit"],
  });
  const status = await ready(engine, async () => {
    const response = await fetch(`http://${host}:${api}/v1/status?owner=${d.owner}`, {
      signal: AbortSignal.timeout(2000),
      redirect: "error",
    }).catch(() => undefined);
    if (!response?.ok) return;
    const value: Status = await response.json();
    if (value.workers && !value.pending && value.jobs.some((j) => j.attempts && j.state === "finalized"))
      return value;
  });
  const capturedAt = new Date().toISOString();
  assert.equal(status.chainId, d.chainId);
  assert(isAddressEqual(status.executor, d.executor));
  const block = await client.getBlock({ blockNumber: BigInt(status.head) });
  const snapshot = await readVault(client, d, d.owner, block.number);
  assert.equal(snapshot.rules.length, 8);
  assert.equal(status.jobs.filter((job) => job.state === "finalized").length, 5);
  for (const rule of snapshot.rules) {
    assert(isAddressEqual(rule.p.token, d.token));
    assert.equal(permissionId(d.chainId, d.loom, rule.p), rule.id);
    assert(status.jobs.some((j) => j.id === rule.id));
  }
  for (const job of status.jobs) {
    job.history = job.history.map(({ state, at, detail }) => ({ state, at, detail }));
    const rule = snapshot.rules.find((rule) => rule.id === job.id);
    assert(rule && isAddressEqual(job.owner, d.owner));
    if (job.state !== "finalized") {
      assert.equal(job.slot, Number(rule.next));
      assert.equal(job.state, rule.status === "Revoked" ? "revoked" : "scheduled");
      continue;
    }
    assert(job.hash);
    const receipt = await client.getTransactionReceipt({ hash: job.hash });
    assert.equal(receipt.status, "success");
    assert.equal(receipt.gasUsed.toString(), job.gasUsed);
    assert.equal(Number(block.number - receipt.blockNumber + 1n), job.confirmations);
    const events = parseEventLogs({ abi: loomAbi, logs: receipt.logs, eventName: "Executed" });
    assert(
      events.some(
        ({ address, args }) =>
          isAddressEqual(address, d.loom) &&
          args.id === job.id &&
          args.slot === BigInt(job.slot) &&
          args.amount === total(rule.p),
      ),
    );
  }
  return { deployment, snapshot, status, blockHash: block.hash, capturedAt };
}

try {
  const data = await capture();
  const contents = JSON.stringify(
    data,
    (_, v) => (typeof v === "bigint" ? `${String(v)}n` : v),
    2,
  ).replace(/"(\d+)n"/g, "$1n");
  assert(
    !/https?:|localhost|127\.0\.0\.1|0x[0-9a-f]{65}/i.test(contents),
    "Unexpected endpoint or payload",
  );
  // Use one checksummed contract address in the deployment and every permission.
  const demoUSD = getAddress(data.deployment.token);
  const generated =
    '// Generated by tooling/capture-preview.ts from disposable Anvil and PostgreSQL.\nimport type { Capture } from "./snapshot";\n\n' +
    `const demoUSD = "${demoUSD}";\n\nexport const capture = ` +
    contents.replace(/"token": "0x[0-9a-f]{40}"/gi, '"token": demoUSD') +
    " satisfies Capture;\n";
  const formatted = execFileSync(
    "node_modules/.bin/biome",
    ["format", "--stdin-file-path=src/preview-data.ts"],
    { input: generated },
  );
  writeFileSync("src/preview-data.ts", formatted);
  console.info("Snapshot", data.capturedAt, "block", data.status.head, "jobs", data.status.jobs.length);
} finally {
  await stop(engine);
  await stop(node);
  const postmaster = join(root, "data/postmaster.pid");
  if (existsSync(postmaster)) execFileSync("bash", ["engine/db.sh", "stop"], { env });
  if (!existsSync(postmaster)) rmSync(root, { recursive: true });
}

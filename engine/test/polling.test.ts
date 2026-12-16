import { strict as assert } from "node:assert";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { type Address, zeroAddress } from "viem";
import { api } from "../src/api.js";
import { scan } from "../src/indexer.js";
import { heartbeatWindow, polling } from "../src/polling.js";
import { Providers } from "../src/rpc.js";
import { database, Store } from "../src/store.js";
import { Worker } from "../src/worker.js";
import { local, port } from "./local.js";

const quiet = polling(false, { IDLE_POLL_MS: "120000" });

test("fixed cadence stays the default and invalid idle or range settings are rejected", () => {
  assert.deepEqual(polling(true, {}), { activeMs: 1000, idleMs: 1000, logRange: 500 });
  assert.deepEqual(polling(false, {}), { activeMs: 3000, idleMs: 3000, logRange: 500 });
  assert.deepEqual(polling(false, { POLL_MS: "4500", LOG_RANGE_BLOCKS: "10" }), {
    activeMs: 4500,
    idleMs: 4500,
    logRange: 10,
  });
  for (const id of ["0", "2999", "120001", "1.2", "abc"])
    assert.throws(() => polling(false, { IDLE_POLL_MS: id }));
  for (const size of ["0", "501", "-1", "1.5", "NaN"])
    assert.throws(() => polling(false, { LOG_RANGE_BLOCKS: size }));
  assert.equal(heartbeatWindow(3000, 3000), 30000);
  assert.equal(heartbeatWindow(120000, 3000), 150000);
});

test("quiet workers wake before due slots and retry deadlines, using chain time for eligibility", async (t) => {
  const pool = database();
  t.after(() => pool.end());
  const db = new Store(pool, randomUUID(), randomUUID());
  await db.migrate();
  const tip = Math.floor(Date.now() / 1000) + 300;
  assert.equal(await db.nextPoll(tip, quiet), 120000);
  const slot = tip + 26;
  await pool.query(
    "insert into jobs(scope,id,slot,owner,state) values ($1,'0x11',$2,'0x11','scheduled')",
    [db.scope, slot],
  );
  assert.equal(await db.nextPoll(tip, quiet), 20000);
  assert.equal(await db.nextPoll(tip + 21, quiet), 3000);
  assert.equal(await db.lease(tip + 21), undefined);
  const lease = await db.lease(slot);
  assert.ok(lease);
  const reclaim = await db.nextPoll(slot, quiet);
  assert.ok(reclaim > 50000 && reclaim <= 60000);
  await db.release(lease, "retry", "fee estimate failed", 15);
  const retry = await db.nextPoll(slot, quiet);
  assert.ok(retry > 10000 && retry <= 15000);
  assert.equal(await db.nextPoll(slot, polling(false, {})), 3000);
});

test("balance waits can sleep but a signed outbox and confirmation tracking retain active cadence", async (t) => {
  const l = await local();
  t.after(l.close);
  const worker = new Worker(l.db, l.providers, { ...l.policy, balancePollSeconds: 120 });
  const waiting = await l.register({ minBalance: 2000000000n });
  await l.sync();
  await worker.work(await l.next());
  assert.equal((await l.job(waiting)).state, "waiting");
  assert.ok((await l.db.nextPoll(Number(await l.now()), quiet)) > 110000);
  const id = await l.register();
  await l.sync();
  await worker.work(await l.next());
  assert.equal((await l.job(id)).state, "ready");
  assert.equal(await l.db.nextPoll(Number(await l.now()), quiet), 3000);
  await worker.monitor();
  await l.sync();
  await l.db.pool.query("update outbox set retry_at=now() where scope=$1", [l.db.scope]);
  await worker.monitor();
  assert.equal((await l.job(id)).state, "confirmed");
  assert.equal(await l.db.nextPoll(Number(await l.now()), quiet), 3000);
  await l.dev.mine({ blocks: 1 });
  await l.sync();
  assert.equal((await l.job(id)).state, "finalized");
  assert.ok((await l.db.nextPoll(Number(await l.now()), quiet)) > 110000);
});

test("log pages respect provider limits and never advance the checkpoint after a failed page", async (t) => {
  const l = await local();
  t.after(l.close);
  const id = await l.register();
  await l.dev.mine({ blocks: 19 });
  const ranges: [bigint, bigint][] = [];
  const original = l.client.getLogs;
  let fail = true;
  const chain = new Proxy(l.client, {
    get(target, key) {
      if (key !== "getLogs") return Reflect.get(target, key);
      return async (query: { fromBlock: bigint; toBlock: bigint; address: Address }) => {
        ranges.push([query.fromBlock, query.toBlock]);
        if (fail && ranges.length === 2) throw new Error("RPC interrupted");
        return original(query);
      };
    },
  });
  const run = () => scan({ chain, store: l.db, manifest: l.d, depth: 2, owners: [], logRange: 2 });
  await assert.rejects(run, /RPC interrupted/);
  assert.equal((await l.db.pool.query("select from cursors where scope=$1", [l.db.scope])).rowCount, 0);
  fail = false;
  ranges.length = 0;
  assert.equal((await run()).behind, true);
  assert.equal(ranges.length, 8);
  assert.equal((await run()).behind, false);
  assert.equal((await l.job(id)).state, "scheduled");
  let next = BigInt(l.d.fromBlock);
  for (const [from, to] of ranges) {
    assert.equal(from, next);
    assert.ok(to >= from && to - from < 2n);
    next = to + 1n;
  }
  assert.equal(next, (await l.client.getBlockNumber()) + 1n);
});

test("status reveals only the requested sponsorship decision and honors an idle heartbeat", async (t) => {
  const l = await local();
  t.after(l.close);
  const progress = { head: 1, tick: Date.now() - 90000, heartbeatMs: 150000 };
  await l.db.heartbeat(progress.heartbeatMs);
  await l.db.pool.query(
    "update workers set seen=seen-interval '90 seconds',valid_until=valid_until-interval '90 seconds' where instance=$1",
    [l.db.instance],
  );
  const server = api(l.db, l.providers, progress, [l.d.owner, l.recipient]);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const status = async (owner?: string) => {
    const response = await fetch(`${host}/v1/status${owner ? `?owner=${owner}` : ""}`);
    const text = await response.text();
    assert.equal(response.status, 200, text);
    assert.ok(!text.toLowerCase().includes(l.recipient.toLowerCase()));
    return JSON.parse(text);
  };
  assert.equal((await status(l.d.owner.toLowerCase())).sponsored, true);
  assert.equal((await status(l.d.executor)).sponsored, false);
  assert.equal((await status(zeroAddress)).sponsored, false);
  assert.equal((await status()).sponsored, false);
  assert.equal((await status()).workers, 1);
  assert.equal((await fetch(`${host}/health`)).status, 200);
  progress.tick = Date.now() - 151000;
  await l.db.pool.query("update workers set valid_until=now()-interval '1 second' where instance=$1", [
    l.db.instance,
  ]);
  assert.equal((await status()).workers, 0);
  assert.equal((await fetch(`${host}/health`)).status, 503);
});

test("a live idle process serves local status without polling on each request and exits promptly", async (t) => {
  const dbDir = process.env.RELAYLOOM_DB_DIR;
  assert.ok(
    dbDir?.startsWith("/tmp/relayloom."),
    "Run with npm test -w engine to use an isolated database",
  );
  const l = await local();
  t.after(l.close);
  const directory = mkdtempSync("/tmp/relayloom-idle.");
  const manifest = `${directory}/deployment.json`;
  writeFileSync(manifest, JSON.stringify(l.d));
  t.after(() => {
    unlinkSync(manifest);
    rmdirSync(directory);
  });
  const tcp = await port();
  const child = spawn(process.execPath, ["--import", "tsx", "src/main.ts"], {
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      RELAYLOOM_DB_DIR: dbDir,
      MANIFEST: manifest,
      PORT: String(tcp),
      POLL_MS: "100",
      IDLE_POLL_MS: "120000",
      LOG_RANGE_BLOCKS: "2",
    },
    stdio: "ignore",
  });
  const done = once(child, "exit");
  t.after(() => {
    if (child.exitCode === null) child.kill("SIGKILL");
  });
  const host = `http://127.0.0.1:${tcp}`;
  for (let i = 0; i < 100; i++) {
    if (
      await fetch(`${host}/health`)
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await wait(50);
  }
  const status = async () => await (await fetch(`${host}/v1/status?owner=${l.d.owner}`)).json();
  const initial = await status();
  assert.equal(initial.sponsored, true);
  await l.dev.mine({ blocks: 2 });
  await wait(350);
  assert.equal((await status()).head, initial.head);
  child.kill("SIGTERM");
  const limit = setTimeout(() => child.kill("SIGKILL"), 3000);
  try {
    assert.deepEqual(await done, [0, null]);
  } finally {
    clearTimeout(limit);
  }
  assert.equal(
    (await l.db.pool.query("select from workers where scope=$1", [`31338:${l.d.loom.toLowerCase()}`]))
      .rowCount,
    0,
  );
});

test("a quiet 60-block gap uses seven RPC calls, or twelve with ten-block log pages", async (t) => {
  const l = await local();
  t.after(l.close);
  await l.sync();
  const methods: string[] = [];
  const proxy = createServer(async (req, res) => {
    try {
      const data: Buffer[] = [];
      for await (const part of req) data.push(part);
      const body = Buffer.concat(data).toString();
      methods.push(JSON.parse(body).method);
      const result = await fetch(l.d.rpc, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      });
      res.setHeader("content-type", "application/json");
      res.end(await result.text());
    } catch {
      res.writeHead(502).end();
    }
  });
  await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", () => resolve()));
  t.after(() => {
    proxy.closeAllConnections();
    proxy.close();
  });
  const providers = new Providers(l.d, [`http://127.0.0.1:${(proxy.address() as AddressInfo).port}`]);
  for (const [range, calls] of [
    [500, 7],
    [10, 12],
  ] as const) {
    await l.dev.mine({ blocks: 60 });
    methods.length = 0;
    await providers.probe();
    const result = await providers.run((chain) =>
      scan({ chain, store: l.db, manifest: l.d, depth: 2, owners: [], logRange: range }),
    );
    assert.equal(result.behind, false);
    assert.equal(methods.filter((m) => m === "eth_getLogs").length, Math.ceil(60 / range));
    assert.equal(methods.length, calls);
    assert.equal(await l.db.nextPoll(result.time, quiet), 120000);
  }
});

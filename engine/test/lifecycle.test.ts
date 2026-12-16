import { strict as assert } from "node:assert";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { parseTransaction } from "viem";
import { api } from "../src/api.js";
import { Providers } from "../src/rpc.js";
import { Worker } from "../src/worker.js";
import { local } from "./local.js";

test("canonical log replay and crash recovery on either side of broadcast", async (t) => {
  const l = await local();
  t.after(l.close);
  const id = await l.register();
  await Promise.all([l.sync(), l.sync(), l.sync()]);
  await l.worker.work(await l.next());
  const intent = await l.db.takeIntent();
  assert.ok(intent);
  assert.equal((await l.job(id)).state, "ready");
  // Fabricate a process exit between broadcast and receipt persistence.
  await l.client.sendRawTransaction({ serializedTransaction: intent.raw });
  await l.resetTimer();
  const restarted = new Worker(l.db, l.providers, l.policy);
  await restarted.monitor();
  await l.sync();
  assert.equal((await l.job(id)).state, "confirmed");
  await l.dev.mine({ blocks: 1 });
  await l.sync();
  const job = await l.job(id);
  assert.equal(job.state, "finalized");
  assert.equal(job.hash, intent.hash);
  assert.equal(job.attempts, 1);
  assert.equal(job.confirmations, 2);
  assert.ok(Number(job.gasUsed) > 21000);
  await l.resetTimer();
  await restarted.monitor();
  assert.equal(await l.db.takeIntent(), undefined);
  assert.equal(await l.db.lease(Number(await l.now())), undefined);
  assert.deepEqual(await l.sdk.status(id), [0n, 10n, false]);
});

test("reorg after confirmation threshold rebuilds and pays exactly one canonical batch", async (t) => {
  const l = await local();
  t.after(l.close);
  const id = await l.register();
  await l.sync();
  const snapshot = await l.dev.snapshot();
  await l.worker.work(await l.next());
  await l.worker.monitor();
  await l.dev.mine({ blocks: 1 });
  await l.sync();
  await l.resetTimer();
  await l.worker.monitor();
  assert.equal((await l.job(id)).state, "finalized");
  await l.dev.revert({ id: snapshot });
  await l.dev.increaseTime({ seconds: 10 });
  await l.dev.mine({ blocks: 3 });
  assert.equal((await l.sync()).rewind, true);
  const fresh = await l.job(id);
  assert.equal(fresh.state, "scheduled");
  assert.equal(fresh.hash, null);
  assert.ok(fresh.history.some((h) => h.state === "orphaned"));
  await l.worker.work(await l.next());
  await l.worker.monitor();
  await l.sync();
  assert.equal((await l.job(id)).state, "confirmed");
  assert.deepEqual(await l.sdk.status(id), [0n, 10n, false]);
  assert.equal((await l.sdk.vault(l.d.owner))[1], 999999990n);
});

test("revocation after simulation wins over reverted receipt and duplicate jobs", async (t) => {
  const l = await local();
  t.after(l.close);
  const id = await l.register();
  await l.sync();
  await l.worker.work(await l.next());
  const intent = await l.db.takeIntent();
  assert.ok(intent);
  await l.sdk.wait(await l.sdk.revoke(id));
  const hash = await l.client.sendRawTransaction({ serializedTransaction: intent.raw });
  assert.equal((await l.client.waitForTransactionReceipt({ hash })).status, "reverted");
  await l.resetTimer();
  await l.worker.monitor();
  assert.equal((await l.job(id)).error, "Mined transaction reverted");
  await l.sync();
  assert.equal((await l.job(id)).state, "revoked");
  assert.deepEqual((await l.sdk.status(id)).slice(1), [0n, true]);
  assert.equal(await l.db.lease(Number(await l.now())), undefined);
});

test("insufficient balance waits, expiry ends retries, gas starvation dead-letters", async (t) => {
  const l = await local();
  t.after(l.close);
  const id = await l.register({ minBalance: 2000000000n, end: (await l.now()) + 10n });
  await l.sync();
  await l.worker.work(await l.next());
  assert.equal((await l.job(id)).state, "waiting");
  await l.dev.increaseTime({ seconds: 20 });
  await l.dev.mine({ blocks: 1 });
  await l.resetTimer();
  await l.worker.work(await l.next());
  assert.equal((await l.job(id)).state, "expired");
  const due = await l.register();
  await l.sync();
  await l.dev.setBalance({ address: l.d.executor, value: 0n });
  for (let i = 0; i < 6; i++) {
    await l.worker.work(await l.next());
    await l.resetTimer();
  }
  const dead = await l.job(due);
  assert.equal(dead.state, "dead");
  assert.equal(dead.error, "Executor needs gas");
  assert.equal(dead.attempts, 6);
  assert.equal(await l.db.takeIntent(), undefined);
});

test("nonce conflict rechecks the exact signed slot before resubmission", async (t) => {
  const l = await local();
  t.after(l.close);
  const id = await l.register();
  await l.sync();
  await l.worker.work(await l.next());
  const hash = await l.wallet.sendTransaction({ account: l.d.executor, to: l.d.owner, value: 1n });
  await l.client.waitForTransactionReceipt({ hash });
  await l.worker.monitor();
  assert.equal((await l.job(id)).state, "retry");
  await l.resetTimer();
  await l.worker.work(await l.next());
  await l.worker.monitor();
  await l.sync();
  assert.equal((await l.job(id)).attempts, 2);
  assert.equal((await l.sdk.status(id))[1], 10n);
});

test("replacement keeps nonce and calldata, raises both fees, journals winning hash", async (t) => {
  const l = await local();
  t.after(l.close);
  const id = await l.register();
  await l.sync();
  await l.dev.setAutomine(false);
  await l.worker.work(await l.next());
  await l.worker.monitor();
  assert.equal((await l.job(id)).state, "pending");
  const raw = async () =>
    parseTransaction(
      (await l.db.pool.query("select raw from outbox where scope=$1", [l.db.scope])).rows[0].raw,
    );
  const first = await raw();
  await l.db.pool.query(
    "update outbox set created=now()-interval '6 seconds',retry_at=now() where scope=$1",
    [l.db.scope],
  );
  await l.worker.monitor();
  const next = await raw();
  assert.equal((await l.job(id)).state, "replaced");
  assert.equal(next.nonce, first.nonce);
  assert.equal(next.data, first.data);
  assert.ok(next.maxFeePerGas! > first.maxFeePerGas!);
  assert.ok(next.maxPriorityFeePerGas! > first.maxPriorityFeePerGas!);
  await l.worker.monitor();
  const winning = (await l.job(id)).hash;
  await l.dev.mine({ blocks: 1 });
  await l.sync();
  const settled = await l.job(id);
  assert.equal(settled.state, "confirmed");
  assert.equal(settled.hash, winning);
  assert.equal((await l.sdk.status(id))[1], 10n);
});

test("RPC timeout failover, read-only status, redaction and health degradation", async (t) => {
  const l = await local();
  t.after(l.close);
  const hanging = createServer(() => {});
  await new Promise<void>((resolve) => hanging.listen(0, "127.0.0.1", () => resolve()));
  t.after(() => {
    hanging.closeAllConnections();
    hanging.close();
  });
  const url = `http://127.0.0.1:${(hanging.address() as AddressInfo).port}/private-rpc-path`;
  const providers = new Providers(l.d, [url, l.d.rpc], 200);
  await providers.probe();
  assert.deepEqual(
    providers.providers.map((p) => p.ok),
    [false, true],
  );
  assert.equal(await providers.run((c) => c.getChainId()), 31338);
  const progress = { head: 1, tick: Date.now() };
  await l.db.heartbeat();
  const server = api(l.db, providers, progress);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  assert.equal((await fetch(`${host}/health`)).status, 200);
  assert.equal((await fetch(`${host}/v1/status?owner=x`)).status, 400);
  assert.equal((await fetch(`${host}/v1/status`, { method: "POST" })).status, 405);
  const body = await (await fetch(`${host}/v1/status?owner=${l.d.owner}`)).text();
  assert.doesNotMatch(body, /private-rpc-path|raw|lease|postgres/);
  assert.equal(JSON.parse(body).workers, 1);
  assert.match(await (await fetch(`${host}/metrics`)).text(), /relayloom_workers 1/);
  progress.tick = 0;
  assert.equal((await fetch(`${host}/health`)).status, 503);
});

test("operator policy changes block existing queued owners before signing", async (t) => {
  const l = await local();
  t.after(l.close);
  const id = await l.register();
  await l.sync();
  const restricted = new Worker(l.db, l.providers, { ...l.policy, owners: [l.recipient] });
  await restricted.work(await l.next());
  assert.equal((await l.job(id)).error, "Owner outside sponsorship policy");
  assert.equal(await l.db.takeIntent(), undefined);
});

test("a receipt lost before the next scan keeps its signed intent recoverable", async (t) => {
  const l = await local();
  t.after(l.close);
  const id = await l.register();
  await l.sync();
  const snapshot = await l.dev.snapshot();
  await l.worker.work(await l.next());
  await l.worker.monitor();
  await l.resetTimer();
  await l.worker.monitor();
  await l.dev.revert({ id: snapshot });
  await l.dev.increaseTime({ seconds: 5 });
  await l.dev.mine({ blocks: 1 });
  assert.equal((await l.sync()).rewind, false);
  await l.resetTimer();
  await l.worker.monitor();
  await l.sync();
  assert.equal((await l.job(id)).state, "confirmed");
  assert.deepEqual(await l.sdk.status(id), [0n, 10n, false]);
});

test("owner withdrawal while a signed transfer awaits mining preserves the in-flight nonce", async (t) => {
  const l = await local();
  t.after(l.close);
  const id = await l.register();
  await l.sync();
  await l.worker.work(await l.next());
  const intent = await l.db.takeIntent();
  assert.ok(intent);
  // Race the last eligibility read. Keep the signed transaction in Anvil's
  // mempool while the canonical vault has insufficient funds for the batch.
  await l.sdk.wait(await l.sdk.withdraw(1000000000n));
  await l.dev.setAutomine(false);
  const hash = await l.client.sendRawTransaction({ serializedTransaction: intent.raw });
  await l.db.pool.query(
    "update outbox set created=now()-interval '10 seconds',retry_at=now() where scope=$1",
    [l.db.scope],
  );
  await l.worker.monitor();
  const pending = await l.job(id);
  assert.equal(pending.state, "reconciling");
  assert.equal(pending.hash, hash);
  await l.resetTimer();
  const held = await l.db.takeIntent();
  assert.ok(held);
  assert.equal(held.hash, hash);
  assert.equal(held.bumps, 0);
  assert.equal(held.observed, true);
  assert.equal(await l.db.lease(Number(await l.now())), undefined);
  await l.dev.mine({ blocks: 1 });
  assert.equal((await l.client.getTransactionReceipt({ hash })).status, "reverted");
  await l.resetTimer();
  await l.worker.monitor();
  assert.equal((await l.job(id)).state, "retry");
  assert.equal(await l.db.takeIntent(), undefined);
});

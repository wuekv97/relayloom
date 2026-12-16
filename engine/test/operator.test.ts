import { strict as assert } from "node:assert";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { zeroAddress } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { api } from "../src/api.js";
import { fieldnet, operatorPolicy } from "../src/config.js";
import { scan } from "../src/indexer.js";
import { polling } from "../src/polling.js";
import { Providers } from "../src/rpc.js";
import { Store } from "../src/store.js";
import { Worker } from "../src/worker.js";
import { local } from "./local.js";

const privateUrl = "http://chain:8545";
const publicUrl = "https://relayloom.app/rpc";
const enabled = { ENABLE_TESTNET: String(fieldnet), OPEN_SPONSORSHIP: "true" };

test("open execution and the HTTP service are restricted to explicitly enabled Fieldnet", async (t) => {
  const l = await local();
  t.after(l.close);
  const d = { ...l.d, chainId: fieldnet, rpc: publicUrl };
  const policy = operatorPolicy(d, enabled, privateUrl);
  assert.equal(policy.open, true);
  assert.equal(policy.dailyLimit, 2400);
  assert.equal(policy.depth, 2);
  assert.throws(() => operatorPolicy(d, { ENABLE_TESTNET: String(fieldnet) }, privateUrl), /ALLOWLIST/);
  assert.throws(
    () => operatorPolicy(d, { ...enabled, OWNER_ALLOWLIST: l.d.owner }, privateUrl),
    /exclusive/,
  );
  assert.throws(
    () => operatorPolicy(d, { ...enabled, ENABLE_TESTNET: "84532" }, privateUrl),
    /ENABLE_TESTNET/,
  );
  for (const endpoint of [
    "http://localhost:8545",
    "http://chain:8545@elsewhere",
    publicUrl,
    privateUrl + "/",
    undefined,
  ])
    assert.throws(() => operatorPolicy(d, enabled, endpoint), /private chain/);
  for (const chainId of [84532, 421614]) {
    const target = { ...d, chainId };
    const env = { ENABLE_TESTNET: String(chainId), OWNER_ALLOWLIST: d.owner };
    assert.equal(operatorPolicy(target, env, "https://operator.invalid").depth, 24);
    assert.throws(() => operatorPolicy(target, env, privateUrl), /HTTPS/);
    assert.throws(() => operatorPolicy(target, { ...env, OWNER_ALLOWLIST: "" }), /ALLOWLIST/);
    assert.throws(() => operatorPolicy(target, { ...env, OWNER_ALLOWLIST: zeroAddress }), /ALLOWLIST/);
    assert.throws(() => operatorPolicy(target, { ...env, OPEN_SPONSORSHIP: "true" }), /exclusive/);
    assert.throws(() => operatorPolicy(target, { ...env, MAX_DAILY_EXECUTIONS: "0" }), /integer/);
  }
});

test("persistent Fieldnet sponsorship signs one real local transaction, honors the UTC limit and resumes", async (t) => {
  const l = await local(fieldnet);
  t.after(l.close);
  // One throwaway executor for this local process, never written to disk.
  const account = privateKeyToAccount(generatePrivateKey());
  await l.dev.setBalance({ address: account.address, value: 10n ** 18n });
  const d = { ...l.d, executor: account.address, rpc: publicUrl };
  const policy = operatorPolicy(d, { ...enabled, MAX_DAILY_EXECUTIONS: "1" }, privateUrl);
  const db = new Store(l.db.pool, l.db.scope, l.db.signer, policy.dailyLimit);
  const providers = new Providers(d, [l.d.rpc]);
  await providers.probe();
  const worker = new Worker(db, providers, { ...l.policy, account });
  const sync = () =>
    scan({ chain: l.client, store: db, manifest: d, depth: policy.depth, owners: policy.owners });
  const first = await l.register({ executor: account.address });
  const progress = { head: (await sync()).head, tick: Date.now() };
  const server = api(db, providers, progress, policy.owners, policy.open);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const url = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const status = async () => await (await fetch(url + "/v1/status?owner=" + d.owner)).json();
  assert.equal((await fetch(url + "/health")).status, 200);
  assert.equal((await fetch(url + "/v1/status")).status, 400);
  const response = await fetch(url + "/v1/status?owner=" + d.owner + "&owner=" + l.recipient);
  assert.equal(response.status, 400);
  assert(!response.headers.has("access-control-allow-origin"));
  assert.equal((await status()).sponsored, true);
  const lease = await db.lease(Number(await l.now()));
  assert(lease);
  await assert.rejects(
    db.reserve(
      lease,
      async () => {
        throw Error("simulation failed");
      },
      0,
    ),
    /simulation failed/,
  );
  assert.equal(await db.canSponsor(), true);
  await worker.work(lease);
  assert.equal((await l.job(first)).state, "ready");
  assert.equal((await status()).sponsored, false);
  await worker.monitor();
  await l.dev.mine({ blocks: 1 });
  progress.head = (await sync()).head;
  await l.resetTimer();
  await worker.monitor();
  const settled = await l.job(first);
  assert.equal(settled.state, "finalized");
  assert(settled.hash);
  assert.equal(
    (await l.client.getTransactionReceipt({ hash: settled.hash })).from.toLowerCase(),
    account.address.toLowerCase(),
  );
  await l.register({ executor: account.address });
  await sync();
  const restart = new Store(db.pool, db.scope, db.signer, policy.dailyLimit);
  assert.equal(await restart.lease(Number(await l.now())), undefined);
  assert.equal(await restart.canSponsor(), false);
  assert(
    (await restart.nextPoll(Number(await l.now()), polling(false, { IDLE_POLL_MS: "60000" }))) >= 3000,
  );
  await db.pool.query("update daily_intents set day=day-1 where signer=$1", [db.signer]);
  assert.equal(await restart.canSponsor(), true);
  assert(await restart.lease(Number(await l.now())));
});

test("an unsponsored self-payment enters history without worker leases or per-address receipt calls", async (t) => {
  const l = await local(84532);
  t.after(l.close);
  const id = await l.register({ executor: zeroAddress, interval: 120n, limit: 100n });
  const chain = new Proxy(l.client, {
    get(target, key) {
      if (key === "getTransactionReceipt" || key === "readContract") throw Error("unlisted RPC work");
      return Reflect.get(target, key);
    },
  });
  const sync = () => scan({ chain, store: l.db, manifest: l.d, depth: 2, owners: [l.recipient] });
  await sync();
  assert.equal(await l.db.lease(Number(await l.now())), undefined);
  const [slot] = await l.sdk.status(id);
  const hash = await l.sdk.execute(id, slot);
  await l.sdk.wait(hash);
  await sync();
  const job = await l.job(id);
  assert.equal(job.hash, hash);
  assert.equal(job.attempts, 0);
  assert.equal(job.state, "confirmed");
  assert.equal(job.gasUsed, null);
  await l.dev.mine({ blocks: 1 });
  await sync();
  assert.equal((await l.job(id)).state, "finalized");
  assert.equal(await l.db.lease(Number(await l.now()) + 1000), undefined);
});

test("temporary provider lag cannot trigger a full deployment replay", async (t) => {
  const l = await local();
  t.after(l.close);
  const earlier = await l.dev.snapshot();
  const id = await l.register();
  await l.sync();
  await l.dev.revert({ id: earlier });
  await assert.rejects(l.sync(), /behind checkpoint/);
  assert.equal((await l.job(id)).state, "scheduled");
  await l.dev.increaseTime({ seconds: 10 });
  await l.dev.mine({ blocks: 2 });
  assert.equal((await l.sync()).rewind, true);
  assert.equal((await l.job(id)).state, "orphaned");
});

import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import pg from "pg";
import { connectionString, database, Store } from "../src/store.js";
import { backoff, bump } from "../src/worker.js";

test("retry and replacement policies enforce growth and cap retry time", () => {
  assert.equal(backoff(1), 2);
  assert.equal(backoff(30), 60);
  assert.equal(bump(100n, 1n), 126n);
  assert.equal(bump(2n, 9n), 9n);
});
test("concurrent leases, fencing, transaction rollback and replay", async (t) => {
  const pool = database();
  t.after(() => pool.end());
  const db = new Store(pool, randomUUID(), randomUUID());
  await db.migrate();
  const insert =
    "insert into jobs(scope,id,slot,owner,state) values ($1,'0x11',100,'0x11','scheduled') on conflict do nothing";
  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.query(insert, [db.scope]);
      throw new Error("lost connection before commit");
    }),
  );
  assert.equal((await db.status(100)).queued, 0);
  await Promise.all(Array.from({ length: 10 }, () => pool.query(insert, [db.scope])));
  assert.equal((await db.status(100)).jobs[0]?.history.length, 1);
  assert.equal(await db.lease(99), undefined);
  const leases = (await Promise.all(Array.from({ length: 30 }, () => db.lease(100)))).filter(Boolean);
  assert.equal(leases.length, 1);
  await pool.query("update jobs set retry_at=now() where scope=$1", [db.scope]);
  const recovered = await db.lease(101);
  assert.ok(recovered);
  await db.release(leases[0]!, "dead", "outdated", 0);
  assert.equal((await db.status(100)).dead, 0);
  assert.equal(
    await db.reserve(
      leases[0]!,
      () => {
        throw new Error("stale worker signed");
      },
      0,
    ),
    false,
  );
  await db.release(recovered, "retry", "provider failed", 5);
  assert.equal(await db.lease(101), undefined);
  const job = (await db.status(100)).jobs[0]!;
  assert.equal(job.error, "provider failed");
  assert.equal(job.attempts, 1);
});
test("only one outstanding reservation per signer across replicas", async (t) => {
  const pool = database();
  t.after(() => pool.end());
  const scope = randomUUID();
  const workers = Array.from({ length: 8 }, () => new Store(pool, scope, scope));
  await workers[0]!.migrate();
  await pool.query(
    `insert into jobs(scope,id,slot,owner,state)
    select $1,'0x11',i,'0x11','scheduled' from generate_series(1,8) i`,
    [scope],
  );
  const claims = await Promise.all(workers.map((w) => w.lease(10)));
  assert.equal(new Set(claims.map((x) => x?.slot)).size, 8);
  const commits = await Promise.all(
    workers.map((w, i) =>
      w.reserve(claims[i]!, async () => ({ nonce: 0, raw: "0x00", hash: "0x01" }), performance.now()),
    ),
  );
  assert.equal(commits.filter(Boolean).length, 1);
  const pending = (await Promise.all(workers.map((w) => w.takeIntent()))).filter(Boolean);
  assert.equal(pending.length, 1);
  const db = workers[0]!;
  await db.settle({ ...pending[0]!, lease: randomUUID() }, "mined", "stale lease");
  assert.equal((await pool.query("select from outbox where scope=$1", [scope])).rowCount, 1);
  await db.settle(pending[0]!, "retry", "transaction reverted");
  assert.equal((await pool.query("select from outbox where scope=$1", [scope])).rowCount, 0);
});

test("terminated backend aborts the transaction, pool reconnects and lease remains claimable", async (t) => {
  const pool = database();
  t.after(() => pool.end());
  const db = new Store(pool, randomUUID(), randomUUID());
  await db.migrate();
  await pool.query(
    "insert into jobs(scope,id,slot,owner,state) values ($1,'0x11',100,'0x11','scheduled')",
    [db.scope],
  );
  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.query("update jobs set state='dead' where scope=$1", [db.scope]);
      await tx.query("select pg_terminate_backend(pg_backend_pid())");
    }),
  );
  const recovered = await db.lease(100);
  assert.ok(recovered);
  assert.equal((await db.status(100)).dead, 0);
});

test("PostgreSQL connection parsing preserves a file-mounted password with reserved characters", (t) => {
  const dir = mkdtempSync("/tmp/relayloom-connection.");
  const path = `${dir}/password`;
  const secret = `${randomUUID()}#/:@%!`;
  writeFileSync(path, `${secret}\n`, { mode: 0o600 });
  t.after(() => {
    unlinkSync(path);
    rmdirSync(dir);
  });
  const db = connectionString("postgresql://relayloom@postgres:5432/relayloom", path);
  const client = new pg.Client({ connectionString: db });
  assert.ok(client.password === secret);
  assert.equal(client.user, "relayloom");
  assert.equal(client.host, "postgres");
});

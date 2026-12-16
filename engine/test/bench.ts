import { strict as assert } from "node:assert";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Providers } from "../src/rpc.js";
import { local } from "./local.js";

function summarize(values: number[]) {
  const sorted = values.toSorted((a, b) => a - b);
  return {
    n: values.length,
    p50: sorted[Math.ceil(values.length * 0.5) - 1],
    p95: sorted[Math.ceil(values.length * 0.95) - 1],
  };
}
const l = await local();
const unresponsive = createServer(() => {});
const n = 25;
try {
  const schedule: number[] = [],
    queue: number[] = [],
    sign: number[] = [],
    endToEnd: number[] = [];
  let total = 0;
  for (let i = 0; i < n; i++) {
    const id = await l.register();
    const begin = performance.now();
    const tip = await l.sync();
    const indexed = performance.now();
    const job = await l.db.lease(tip.time);
    const claimed = performance.now();
    assert.equal(job?.id, id);
    await l.worker.work(job!);
    sign.push(performance.now() - claimed);
    await l.worker.monitor();
    await l.sync();
    const finished = performance.now();
    queue.push(claimed - indexed);
    schedule.push(claimed - begin);
    endToEnd.push(finished - begin);
    total += finished - begin;
    assert.equal((await l.job(id)).state, "confirmed");
    // Skip only the fixed receipt polling timer, without changing chain state.
    await l.resetTimer();
    await l.worker.monitor();
  }
  const status = await l.db.status(Number(await l.client.getBlockNumber()));
  assert.equal(new Set(status.jobs.map((j) => j.hash)).size, n);
  assert.equal((await l.sdk.vault(l.d.owner))[1], 1000000000n - 10n * BigInt(n));
  await new Promise<void>((resolve) => unresponsive.listen(0, "127.0.0.1", () => resolve()));
  const url = `http://127.0.0.1:${(unresponsive.address() as AddressInfo).port}`;
  const rpc = new Providers(l.d, [url, l.d.rpc], 200);
  const start = performance.now();
  await rpc.probe();
  assert.equal(await rpc.run((c) => c.getChainId()), 31338);
  const failover = performance.now() - start;
  await l.register();
  await l.sync();
  const lease = await l.next();
  const recoveryStart = performance.now();
  await l.resetTimer();
  const reclaimed = await l.next();
  const recovery = performance.now() - recoveryStart;
  assert.equal(reclaimed.id, lease.id);
  assert.notEqual(reclaimed.lease, lease.lease);
  console.log(
    JSON.stringify(
      {
        scheduleMs: summarize(schedule),
        leaseMs: summarize(queue),
        prepareMs: summarize(sign),
        confirmedMs: summarize(endToEnd),
        activeCyclesPerSecond: (n * 1000) / total,
        probeFailoverMs: failover,
        forcedLeaseRecoveryMs: recovery,
        uniqueExecutions: n,
      },
      null,
      2,
    ),
  );
} finally {
  unresponsive.closeAllConnections();
  unresponsive.close();
  await l.close();
}

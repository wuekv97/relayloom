import { type Deployment, decodeEvents, loomAbi } from "@relayloom/sdk";
import { type Address, type Hash, isAddressEqual, type PublicClient, zeroAddress } from "viem";
import type { Store } from "./store.js";

interface Scan {
  chain: PublicClient;
  store: Store;
  manifest: Deployment;
  depth: number;
  owners: Address[];
  logRange?: number;
}

/**
 * Read a bounded canonical range before taking database locks. Commit with a checkpoint
 * compare-and-swap so overlapping scanners cannot roll back a faster replica.
 */
export async function scan({ chain, store, manifest: d, depth, owners, logRange = 500 }: Scan) {
  if (!Number.isInteger(logRange) || logRange < 1 || logRange > 500) throw Error("Invalid log range");
  const cursor = (
    await store.pool.query<{ height: string; hash: Hash }>(
      "select height,hash from cursors where scope=$1",
      [store.scope],
    )
  ).rows[0];
  const head = await chain.getBlock({ blockTag: "latest" });
  if (head.number < BigInt(d.fromBlock)) throw new Error("RPC behind deployment");
  // A lagging fallback cannot prove a reorg. Wait for it to cover the
  // checkpoint instead of replaying the complete deployment on every switch.
  if (cursor && head.number < BigInt(cursor.height)) throw Error("RPC behind checkpoint");
  const rewind =
    !!cursor && (await chain.getBlock({ blockNumber: BigInt(cursor.height) })).hash !== cursor.hash;
  const fromBlock = cursor && !rewind ? BigInt(cursor.height) + 1n : BigInt(d.fromBlock);
  if (fromBlock > head.number)
    return { head: Number(head.number), time: Number(head.timestamp), behind: false, rewind };
  // Limit a catch-up pass to 500 blocks and eight log requests. Commit
  // the checkpoint only after all pages and the final hash check succeed.
  const ceiling = fromBlock + BigInt(Math.min(500, logRange * 8)) - 1n;
  const toBlock = ceiling < head.number ? ceiling : head.number;
  const checkpoint = toBlock === head.number ? head : await chain.getBlock({ blockNumber: toBlock });
  const logs: ReturnType<typeof decodeEvents> = [];
  const stride = BigInt(logRange);
  for (let start = fromBlock; start <= toBlock; start += stride) {
    const end = start + stride - 1n;
    const page = await chain.getLogs({
      address: d.loom,
      fromBlock: start,
      toBlock: end < toBlock ? end : toBlock,
    });
    logs.push(...decodeEvents(d.loom, page));
  }
  const changed = new Map<Hash, Address>();
  const paid: {
    id: Hash;
    slot: number;
    owner: Address;
    hash: Hash;
    gas: bigint | null;
    height: number;
  }[] = [];
  for (const log of logs) {
    if (log.eventName !== "Activated" && log.eventName !== "Executed" && log.eventName !== "Revoked")
      continue;
    const { id, owner } = log.args;
    const sponsored = !owners.length || owners.some((a) => isAddressEqual(a, owner));
    if (sponsored) changed.set(id, owner);
    if (log.eventName === "Executed") {
      const hash = log.transactionHash!;
      // An Executed log is already evidence of a successful settlement.
      // Keep public self-paid history without creating work or making an
      // additional receipt request for every unlisted address.
      const receipt = sponsored ? await chain.getTransactionReceipt({ hash }) : undefined;
      if (receipt && (receipt.blockHash !== log.blockHash || receipt.status !== "success"))
        throw new Error("Receipt moved");
      paid.push({
        id,
        owner,
        hash,
        slot: Number(log.args.slot),
        gas: receipt?.gasUsed ?? null,
        height: Number(log.blockNumber),
      });
    }
  }
  const tasks: { id: Hash; owner: Address; slot: number; revoked: boolean }[] = [];
  for (const [id, owner] of changed) {
    const read = { abi: loomAbi, address: d.loom, args: [id], blockNumber: toBlock } as const;
    const [p, [next, , revoked]] = await Promise.all([
      chain.readContract({ ...read, functionName: "permission" }),
      chain.readContract({ ...read, functionName: "status" }),
    ]);
    if (!isAddressEqual(p.executor, d.executor) && p.executor !== zeroAddress) continue;
    // A malicious far-future timestamp must not overflow bigint in Postgres.
    if (next === 0n || next > BigInt(Number.MAX_SAFE_INTEGER)) continue;
    tasks.push({ id, owner, slot: Number(next), revoked });
  }
  if ((await chain.getBlock({ blockNumber: toBlock })).hash !== checkpoint.hash)
    throw new Error("Checkpoint moved");
  const committed = await store.transaction(async (tx) => {
    const scope = store.scope;
    const claim = cursor
      ? await tx.query(`update cursors set height=$2,hash=$3 where scope=$1 and hash=$4`, [
          scope,
          toBlock,
          checkpoint.hash,
          cursor.hash,
        ])
      : await tx.query("insert into cursors values($1,$2,$3) on conflict do nothing", [
          scope,
          toBlock,
          checkpoint.hash,
        ]);
    if (!claim.rowCount) return false;
    if (rewind)
      await tx.query(
        `update jobs set state='orphaned',height=null,gas=null,hash=null,
      lease=null,error=null,detail='Checkpoint changed. Replaying canonical events.' where scope=$1`,
        [scope],
      );
    for (const job of paid) {
      await tx.query(
        `insert into jobs(scope,id,slot,owner,state,hash,height,gas,detail)
        values($1,$2,$3,$4,'confirmed',$5,$6,$7,$5)
        on conflict(scope,id,slot) do update set state='confirmed',lease=null,hash=$5,height=$6,
          gas=$7,detail=$5,error=null`,
        [scope, job.id, job.slot, job.owner, job.hash, job.height, job.gas],
      );
    }
    for (const job of tasks) {
      await tx.query(
        `insert into jobs(scope,id,slot,owner,state,detail)
        values($1,$2,$3,$4,$5,$6)
        on conflict(scope,id,slot) do update set state=$5,lease=null,detail=$6,error=null,
          retry_at=now() where jobs.state='orphaned' or $5='revoked'`,
        [
          scope,
          job.id,
          job.slot,
          job.owner,
          job.revoked ? "revoked" : "scheduled",
          job.revoked ? "Owner revoked" : "On-chain schedule",
        ],
      );
    }
    await tx.query(
      `update jobs set state='finalized',detail='Confirmation threshold met'
      where scope=$1 and state='confirmed' and height<=$2`,
      [scope, toBlock - BigInt(depth) + 1n],
    );
    return true;
  });
  return {
    head: Number(toBlock),
    time: Number(checkpoint.timestamp),
    behind: !committed || toBlock < head.number,
    rewind,
  };
}

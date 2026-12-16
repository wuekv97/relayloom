import { type Deployment, loomAbi } from "@relayloom/sdk";
import {
  type Address,
  createWalletClient,
  custom,
  defineChain,
  encodeFunctionData,
  isAddressEqual,
  keccak256,
  type PrivateKeyAccount,
  type PublicClient,
  parseTransaction,
  recoverTransactionAddress,
  TransactionReceiptNotFoundError,
  zeroAddress,
} from "viem";
import { fieldnet } from "./config.js";
import { failure, PolicyError, type Providers } from "./rpc.js";
import type { Intent, Lease, Occurrence, Store } from "./store.js";

export interface Policy {
  account?: PrivateKeyAccount;
  owners?: Address[];
  maxFee: bigint;
  maxGas: bigint;
  replaceSeconds: number;
  balancePollSeconds?: number;
}

export const backoff = (attempt: number) => Math.min(60, 2 ** attempt);
export function bump(old: bigint, estimate: bigint) {
  const minimum = (old * 5n) / 4n + 1n;
  return estimate > minimum ? estimate : minimum;
}

export class Worker {
  constructor(
    readonly db: Store,
    readonly rpc: Providers,
    readonly policy: Policy,
  ) {}

  private async check(client: PublicClient, item: Occurrence) {
    const d = this.rpc.deployment;
    const base = { address: d.loom, abi: loomAbi } as const;
    const [p, [next, , revoked], head] = await Promise.all([
      client.readContract({ ...base, functionName: "permission", args: [item.id] }),
      client.readContract({ ...base, functionName: "status", args: [item.id] }),
      client.getBlock({ blockTag: "latest" }),
    ]);
    if (revoked) return "revoked";
    if (next !== BigInt(item.slot) || head.timestamp < next) return "scheduled";
    if (head.timestamp > p.end) return "expired";
    if (this.policy.owners?.length && !this.policy.owners.some((a) => isAddressEqual(a, p.owner)))
      throw new PolicyError("Owner outside sponsorship policy");
    if (p.executor !== zeroAddress && !isAddressEqual(p.executor, d.executor))
      throw new PolicyError("Different executor required");
    const [, balance] = await client.readContract({ ...base, functionName: "vaults", args: [p.owner] });
    if (balance < p.minBalance || balance < p.amounts.reduce((sum, n) => sum + n, 0n)) return "waiting";
    return "due";
  }

  private async sign(client: PublicClient, item: Occurrence, prior?: Intent) {
    const d = this.rpc.deployment;
    const call = {
      address: d.loom,
      abi: loomAbi,
      functionName: "execute",
      args: [item.id, BigInt(item.slot)],
      account: d.executor,
    } as const;
    await client.simulateContract(call);
    const [estimate, gasEstimate, balance, nonce] = await Promise.all([
      client.estimateFeesPerGas({ type: "eip1559", chain: null }),
      client.estimateContractGas({ ...call, blockTag: "latest" }),
      client.getBalance({ address: d.executor }),
      prior?.nonce ?? client.getTransactionCount({ address: d.executor, blockTag: "pending" }),
    ]);
    const old = prior && parseTransaction(prior.raw);
    const maxFeePerGas = old ? bump(old.maxFeePerGas!, estimate.maxFeePerGas) : estimate.maxFeePerGas;
    const maxPriorityFeePerGas = old
      ? bump(old.maxPriorityFeePerGas!, estimate.maxPriorityFeePerGas)
      : estimate.maxPriorityFeePerGas;
    const gas = (gasEstimate * 125n) / 100n;
    if (maxFeePerGas > this.policy.maxFee || gas > this.policy.maxGas)
      throw new PolicyError("Execution exceeds gas policy");
    if (gas * maxFeePerGas > balance) throw new PolicyError("Executor needs gas");
    const wallet = createWalletClient({
      account: this.policy.account ?? d.executor,
      chain: defineChain({
        id: d.chainId,
        name: d.chainId === fieldnet ? "Fieldnet Testnet" : "Relayloom",
        nativeCurrency:
          d.chainId === fieldnet
            ? { name: "Test Ether", symbol: "TETH", decimals: 18 }
            : { name: "Ether", symbol: "ETH", decimals: 18 },
        rpcUrls: { default: { http: [] } },
      }),
      transport: custom({ request: client.request }, { retryCount: 0 }),
    });
    const data = encodeFunctionData(call);
    const raw = await wallet.signTransaction({
      to: d.loom,
      data,
      nonce,
      type: "eip1559",
      gas,
      maxFeePerGas,
      maxPriorityFeePerGas,
    });
    await assertIntent(d, { ...item, raw, nonce }, this.policy);
    return { raw, nonce, hash: keccak256(raw) };
  }

  async work(item: Lease) {
    const start = performance.now();
    try {
      const eligible = await this.rpc.run((c) => this.check(c, item));
      if (eligible !== "due") {
        const detail = {
          waiting: "Balance below required amount",
          scheduled: "Awaiting canonical schedule",
          expired: "Validity period ended",
          revoked: "Owner revoked",
        };
        await this.db.release(
          item,
          eligible,
          detail[eligible],
          eligible === "waiting" ? (this.policy.balancePollSeconds ?? 5) : 2,
        );
        return;
      }
      const signed = await this.db.reserve(item, () => this.rpc.run((c) => this.sign(c, item)), start);
      if (!signed) await this.db.release(item, "scheduled", "Signer busy", 1);
    } catch (e) {
      await this.db.release(
        item,
        item.attempts >= 5 ? "dead" : "retry",
        failure(e),
        backoff(item.attempts + 1),
      );
    }
  }

  async monitor() {
    const item = await this.db.takeIntent();
    if (!item) return;
    const d = this.rpc.deployment;
    try {
      await assertIntent(d, item, this.policy);
      const receipt = await this.rpc.run((c) =>
        c.getTransactionReceipt({ hash: item.hash }).catch((e) => {
          if (e instanceof TransactionReceiptNotFoundError) return null;
          throw e;
        }),
      );
      if (receipt) {
        if (receipt.status === "reverted")
          await this.db.settle(item, "retry", "Mined transaction reverted");
        else await this.db.settle(item, "mined", "Receipt present");
        return;
      }
      const nonce = await this.rpc.run((c) =>
        c.getTransactionCount({ address: d.executor, blockTag: "latest" }),
      );
      if (nonce > item.nonce) {
        // A replaced hash or independent transaction may have won. Canonical
        // Executed logs override retries. Every new attempt rechecks the exact slot.
        await this.db.settle(item, "retry", "Nonce consumed by another transaction");
        return;
      }
      const known = await this.rpc.run((c) =>
        c.getTransaction({ hash: item.hash }).catch((e) => {
          if (e instanceof Error && e.name === "TransactionNotFoundError") return null;
          throw e;
        }),
      );
      const eligible = await this.rpc.run((c) => this.check(c, item));
      if (eligible !== "due") {
        // The owner can revoke or withdraw while a transaction is in flight.
        // Never lose the nonce reservation or bump an ineligible transaction.
        // Remember prior observations across restarts and RPC pool changes.
        const observed =
          item.observed ||
          !!known ||
          (await this.rpc.run((c) =>
            c.getTransactionCount({ address: d.executor, blockTag: "pending" }),
          )) > item.nonce;
        if (observed)
          await this.db.settle(
            item,
            "reconciling",
            "Eligibility changed while nonce pending",
            undefined,
            true,
          );
        else await this.db.settle(item, "retry", "Permission or balance changed before submission");
        return;
      }
      if (item.age >= this.policy.replaceSeconds && item.bumps < 3) {
        const replacement = await this.rpc.run((c) => this.sign(c, item, item));
        await this.db.settle(item, "replaced", replacement.hash, replacement);
        return;
      }
      if (item.bumps >= 3 && item.age >= this.policy.replaceSeconds) {
        await this.db.settle(
          item,
          known ? "reconciling" : "retry",
          known
            ? "Fee escalation exhausted, transaction pending"
            : "Transaction dropped after replacements",
        );
        return;
      }
      if (!known) await this.rpc.run((c) => c.sendRawTransaction({ serializedTransaction: item.raw }));
      await this.db.settle(item, "pending", item.hash);
    } catch (e) {
      await this.db.settle(item, "reconciling", failure(e));
    }
  }
}

async function assertIntent(
  d: Deployment,
  item: Occurrence & Pick<Intent, "raw" | "nonce">,
  policy: Policy,
) {
  const tx = parseTransaction(item.raw);
  const data = encodeFunctionData({
    abi: loomAbi,
    functionName: "execute",
    args: [item.id, BigInt(item.slot)],
  });
  if (
    tx.type !== "eip1559" ||
    tx.chainId !== d.chainId ||
    !tx.to ||
    !isAddressEqual(tx.to, d.loom) ||
    tx.value ||
    tx.data !== data ||
    tx.nonce !== item.nonce ||
    !tx.gas ||
    tx.gas > policy.maxGas ||
    !tx.maxFeePerGas ||
    tx.maxFeePerGas > policy.maxFee ||
    !isAddressEqual(
      await recoverTransactionAddress({ serializedTransaction: item.raw as `0x02${string}` }),
      d.executor,
    )
  )
    throw new PolicyError("Signed transaction does not match intent");
}

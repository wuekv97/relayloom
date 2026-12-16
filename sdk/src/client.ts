import {
  type Account,
  type Address,
  type Hash,
  type Hex,
  isAddress,
  isAddressEqual,
  type PublicClient,
  type WalletClient,
} from "viem";
import { loomAbi, tokenAbi } from "./abi.js";
import {
  asLoomError,
  type Deployment,
  LoomError,
  type Permission,
  typedPermission,
  validatePermission,
} from "./permission.js";

/** Verify network and configured asset. The manifest itself must come from a trusted source. */
export async function discover(client: PublicClient, d: Deployment) {
  return checked(async () => {
    if ((await client.getChainId()) !== d.chainId) throw new LoomError("network", "Unexpected network");
    if (!isAddress(d.loom) || !isAddress(d.token))
      throw new LoomError("contract", "Invalid deployment address");
    const token = await client.readContract({ address: d.loom, abi: loomAbi, functionName: "token" });
    if (!isAddressEqual(token, d.token)) throw new LoomError("contract", "Unexpected token");
    return { loom: d.loom, token, fromBlock: BigInt(d.fromBlock) };
  });
}

async function checked<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (cause) {
    throw asLoomError(cause);
  }
}

export interface RelayloomClient {
  createVault(): Promise<Hash>;
  approve(amount: bigint): Promise<Hash>;
  deposit(amount: bigint): Promise<Hash>;
  withdraw(amount: bigint): Promise<Hash>;
  sign(p: Permission): Promise<Hex>;
  activate(p: Permission, signature: Hex): Promise<Hash>;
  simulate(id: Hex, slot: bigint): Promise<void>;
  execute(id: Hex, slot: bigint): Promise<Hash>;
  revoke(id: Hex): Promise<Hash>;
  invalidateNonce(nonce: bigint): Promise<Hash>;
  status(id: Hex): Promise<readonly [bigint, bigint, boolean]>;
  permission(id: Hex): Promise<Permission>;
  vault(owner: Address): Promise<readonly [boolean, bigint]>;
  ids(owner: Address): Promise<readonly Hex[]>;
  wait(hash: Hash, confirmations?: number): ReturnType<PublicClient["waitForTransactionReceipt"]>;
}

type Action =
  | { functionName: "createVault" }
  | { functionName: "deposit" | "withdraw" | "invalidateNonce"; args: readonly [bigint] }
  | { functionName: "activate"; args: readonly [Permission, Hex] }
  | { functionName: "revoke"; args: readonly [Hex] }
  | { functionName: "execute"; args: readonly [Hex, bigint] };

/** All writes simulate first, then return a submission hash. Use wait before a dependent step. */
export function relayloom(
  d: Deployment,
  client: PublicClient,
  wallet: WalletClient,
  account: Account | Address,
): RelayloomClient {
  const vault = { address: d.loom, abi: loomAbi } as const;
  const address = typeof account === "string" ? account : account.address;
  async function network() {
    await discover(client, d);
    if (!wallet.chain || wallet.chain.id !== d.chainId || (await wallet.getChainId()) !== d.chainId)
      throw new LoomError("network", "Wallet chain mismatch");
    return wallet.chain;
  }
  function send(action: Action) {
    return checked(async () => {
      const chain = await network();
      await client.simulateContract({ ...vault, ...action, account });
      return wallet.writeContract({ ...vault, ...action, account, chain });
    });
  }
  return {
    createVault: () => send({ functionName: "createVault" }),
    approve: (amount) =>
      checked(async () => {
        const chain = await network();
        const args = {
          account,
          address: d.token,
          abi: tokenAbi,
          functionName: "approve",
          args: [d.loom, amount],
        } as const;
        await client.simulateContract(args);
        return wallet.writeContract({ ...args, chain });
      }),
    deposit: (amount) => send({ functionName: "deposit", args: [amount] }),
    withdraw: (amount) => send({ functionName: "withdraw", args: [amount] }),
    sign: (p) =>
      checked(async () => {
        await network();
        if (!isAddressEqual(p.owner, address)) throw new LoomError("permission", "Owner mismatch");
        validatePermission(p, d.loom, d.token, (await client.getBlock()).timestamp);
        return wallet.signTypedData({ account, ...typedPermission(d.chainId, d.loom, p) });
      }),
    activate: (p, signature) => send({ functionName: "activate", args: [p, signature] }),
    simulate: (id, slot) =>
      checked(async () => {
        await network();
        await client.simulateContract({ ...vault, account, functionName: "execute", args: [id, slot] });
      }),
    execute: (id, slot) => send({ functionName: "execute", args: [id, slot] }),
    revoke: (id) => send({ functionName: "revoke", args: [id] }),
    invalidateNonce: (nonce) => send({ functionName: "invalidateNonce", args: [nonce] }),
    status: (id) => checked(() => client.readContract({ ...vault, functionName: "status", args: [id] })),
    permission: (id) =>
      checked(() => client.readContract({ ...vault, functionName: "permission", args: [id] })),
    ids: (owner) => checked(() => client.readContract({ ...vault, functionName: "ids", args: [owner] })),
    vault: (owner) =>
      checked(() => client.readContract({ ...vault, functionName: "vaults", args: [owner] })),
    wait: (hash, confirmations = 1) =>
      checked(async () => {
        let displaced = false;
        const receipt = await client.waitForTransactionReceipt({
          hash,
          confirmations,
          onReplaced({ reason }) {
            if (reason !== "repriced") displaced = true;
          },
        });
        if (displaced) throw new LoomError("receipt", "Original transaction was cancelled or replaced");
        if (receipt.status !== "success") throw new LoomError("receipt", "Transaction reverted");
        return receipt;
      }),
  };
}

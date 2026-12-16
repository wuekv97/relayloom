import { type Deployment, loomAbi, type Permission, tokenAbi } from "@relayloom/sdk";
import type { Address, Hash, PublicClient } from "viem";
import type { Status } from "../engine/src/types";

export const total = (p: Permission) => p.amounts.reduce((a, b) => a + b, 0n);

type VaultClient = Pick<PublicClient, "getChainId" | "readContract"> & {
  getBlock(args: { blockNumber?: bigint }): Promise<{ number: bigint; timestamp: bigint }>;
};

/** Live reads and offline captures use the same permission states and a single block. */
export async function readVault(client: VaultClient, d: Deployment, owner: Address, atBlock?: bigint) {
  if (
    (await client.getChainId()) !== d.chainId ||
    (
      await client.readContract({ address: d.loom, abi: loomAbi, functionName: "token" })
    ).toLowerCase() !== d.token.toLowerCase()
  )
    throw Error("Deployment mismatch");
  const { number: blockNumber, timestamp: now } = await client.getBlock({ blockNumber: atBlock });
  const contract = { address: d.loom, abi: loomAbi, blockNumber } as const;
  const args = [owner] as const;
  const [[created, balance], ids, wallet] = await Promise.all([
    client.readContract({ ...contract, functionName: "vaults", args }),
    client.readContract({ ...contract, functionName: "ids", args }),
    client.readContract({
      address: d.token,
      abi: tokenAbi,
      functionName: "balanceOf",
      args,
      blockNumber,
    }),
  ]);
  const rules = await Promise.all(
    [...ids].reverse().map(async (id) => {
      const args = [id] as const;
      const [p, [next, spent, revoked]] = await Promise.all([
        client.readContract({ ...contract, functionName: "permission", args }),
        client.readContract({ ...contract, functionName: "status", args }),
      ]);
      const status = revoked
        ? "Revoked"
        : !next
          ? "Complete"
          : now > p.end
            ? "Expired"
            : p.minBalance > balance || balance < total(p)
              ? "Waiting"
              : "Active";
      return {
        id,
        p,
        next,
        spent,
        status,
      };
    }),
  );
  return { owner, created, balance, wallet, rules, now, blockNumber };
}

export type Capture = {
  deployment: Omit<Deployment, "rpc">;
  snapshot: Awaited<ReturnType<typeof readVault>>;
  status: Status;
  blockHash: Hash;
  capturedAt: string;
};

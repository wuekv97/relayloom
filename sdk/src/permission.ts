import {
  type Address,
  BaseError,
  type ContractFunctionArgs,
  ContractFunctionRevertedError,
  type Hex,
  hashTypedData,
  isAddress,
  isAddressEqual,
  type Log,
  maxUint256,
  parseEventLogs,
  zeroAddress,
} from "viem";
import { loomAbi, tokenAbi } from "./abi.js";

export { loomAbi, tokenAbi };

export type Permission = ContractFunctionArgs<typeof loomAbi, "view", "digest">[0];
export interface Deployment {
  chainId: number;
  rpc: string;
  loom: Address;
  token: Address;
  owner: Address;
  executor: Address;
  fromBlock: number;
}

export const permissionTypes = {
  Permission: [
    { name: "owner", type: "address" },
    { name: "executor", type: "address" },
    { name: "token", type: "address" },
    { name: "recipients", type: "address[]" },
    { name: "amounts", type: "uint256[]" },
    { name: "limit", type: "uint256" },
    { name: "minBalance", type: "uint256" },
    { name: "start", type: "uint256" },
    { name: "end", type: "uint256" },
    { name: "interval", type: "uint256" },
    { name: "nonce", type: "uint256" },
  ],
} as const;

export class LoomError extends Error {
  constructor(
    readonly code: "permission" | "network" | "contract" | "revert" | "receipt" | "rpc",
    message: string,
    cause?: unknown,
  ) {
    super(message, { cause });
    this.name = "LoomError";
  }
}

export function asLoomError(error: unknown): LoomError {
  if (error instanceof LoomError) return error;
  if (error instanceof BaseError) {
    const revert = error.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError)
      return new LoomError("revert", revert.data?.errorName ?? revert.shortMessage, error);
    return new LoomError("rpc", error.shortMessage, error);
  }
  return new LoomError(
    "rpc",
    error instanceof Error ? error.message : "Unexpected provider error",
    error,
  );
}

export function validatePermission(p: Permission, loom: Address, token: Address, now?: bigint) {
  const reject = (message: string): never => {
    throw new LoomError("permission", message);
  };
  if (
    !isAddress(loom) ||
    loom === zeroAddress ||
    !isAddress(token) ||
    token === zeroAddress ||
    !isAddress(p.owner) ||
    p.owner === zeroAddress ||
    !isAddress(p.executor) ||
    !isAddress(p.token) ||
    !isAddressEqual(p.token, token)
  )
    reject("Check vault, token, owner and executor addresses");
  if (p.recipients.length < 1 || p.recipients.length > 16 || p.amounts.length !== p.recipients.length)
    reject("Supply 1 to 16 recipient and amount pairs");
  for (const recipient of p.recipients) {
    if (!isAddress(recipient) || recipient === zeroAddress || isAddressEqual(recipient, loom))
      reject("Invalid recipient");
  }
  for (const value of [...p.amounts, p.limit, p.minBalance, p.start, p.end, p.interval, p.nonce]) {
    if (typeof value !== "bigint" || value < 0n || value > maxUint256)
      reject("Amounts and times must fit uint256");
  }
  if (p.start === 0n || p.end < p.start || (now !== undefined && p.end < now))
    reject("Invalid or expired time window");
  if (p.amounts.includes(0n) || p.amounts.reduce((sum, n) => sum + n, 0n) > p.limit)
    reject("Each transfer must be positive and the batch must fit the limit");
}

export function createPermission(
  d: Deployment,
  input: Omit<Permission, "nonce" | "token"> & { nonce?: bigint },
): Permission {
  const nonce =
    input.nonce ??
    crypto.getRandomValues(new BigUint64Array(4)).reduce((acc, current) => (acc << 64n) + current, 0n);
  const p = { ...input, nonce, token: d.token };
  validatePermission(p, d.loom, d.token);
  return p;
}

export function typedPermission(chainId: number, loom: Address, permission: Permission) {
  return {
    domain: { name: "Relayloom", version: "1", chainId, verifyingContract: loom },
    types: permissionTypes,
    primaryType: "Permission",
    message: permission,
  } as const;
}

export function permissionId(chainId: number, loom: Address, p: Permission): Hex {
  return hashTypedData(typedPermission(chainId, loom, p));
}

/** Decode events emitted by this deployment only. */
export function decodeEvents(loom: Address, logs: readonly Log[]) {
  return parseEventLogs({
    abi: loomAbi,
    logs: logs.filter((log) => isAddressEqual(log.address, loom)),
    strict: true,
  });
}

import type { Deployment } from "@relayloom/sdk";
import { type Address, isAddress, zeroAddress } from "viem";

export const fieldnet = 827449;

export function positive(input: string | undefined, value: number) {
  const n = Number(input ?? value);
  if (!Number.isSafeInteger(n) || n < 1) throw new Error("Expected positive integer");
  return n;
}

/** Open sponsorship is deliberately unavailable on every public testnet. */
export function operatorPolicy(d: Deployment, env: NodeJS.ProcessEnv, endpoints?: string) {
  if (
    ![31338, 84532, 421614, fieldnet].includes(d.chainId) ||
    ![d.token, d.loom, d.executor].every((a) => isAddress(a) && a !== zeroAddress) ||
    !Number.isSafeInteger(d.fromBlock) ||
    d.fromBlock < 0
  )
    throw Error("Unsupported deployment");
  const local = d.chainId === 31338;
  const privateChain = d.chainId === fieldnet;
  if (!local && env.ENABLE_TESTNET !== String(d.chainId))
    throw Error("Set ENABLE_TESTNET to the target chain ID");
  if (privateChain && d.rpc !== "https://relayloom.app/rpc")
    throw Error("Invalid Fieldnet public endpoint");
  const owners = (env.OWNER_ALLOWLIST ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean) as Address[];
  const open = env.OPEN_SPONSORSHIP === "true";
  if (open && (!privateChain || owners.length > 0))
    throw Error("Open sponsorship is exclusive to Fieldnet, omit OWNER_ALLOWLIST");
  if (owners.some((a) => !isAddress(a) || a === zeroAddress) || (!local && !open && !owners.length))
    throw Error("Configure OWNER_ALLOWLIST");
  const urls = (endpoints || d.rpc).split(",").map((s) => s.trim());
  for (const url of urls) {
    if (!URL.canParse(url)) throw new Error("Invalid RPC URL");
    const target = new URL(url);
    if (privateChain) {
      if (url !== "http://chain:8545") throw Error("Fieldnet requires the private chain service");
    } else if (
      local
        ? !["127.0.0.1", "localhost", "[::1]"].includes(target.hostname)
        : target.protocol !== "https:"
    )
      throw Error("Use loopback for local RPC and HTTPS for testnets");
  }
  const dailyLimit =
    env.MAX_DAILY_EXECUTIONS === undefined && !open
      ? undefined
      : positive(env.MAX_DAILY_EXECUTIONS, 2400);
  return {
    local,
    open,
    owners,
    urls,
    dailyLimit,
    depth: positive(env.CONFIRMATIONS, local || privateChain ? 2 : 24),
  };
}

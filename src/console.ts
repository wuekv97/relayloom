import type { Deployment, Permission } from "@relayloom/sdk";
import { type Address, isAddress, zeroAddress } from "viem";
import type { Status } from "../engine/src/types";
import { network } from "./network";
import { liveTestnet } from "./routes";
import { readVault } from "./snapshot";

export { total } from "./snapshot";
export function description(p: Permission) {
  return p.recipients.length > 1
    ? "Treasury distribution"
    : p.minBalance
      ? "Conditional payment"
      : p.interval
        ? "Recurring payment"
        : "One-time transfer";
}
export function cadence(seconds: bigint) {
  if (!seconds) return "Once";
  for (const [unit, name] of [
    [604800n, "week"],
    [86400n, "day"],
    [3600n, "hour"],
    [60n, "min"],
    [1n, "sec"],
  ] as const) {
    if (seconds % unit === 0n)
      return "Every " + (seconds === unit ? name : String(seconds / unit) + " " + name + "s");
  }
}
// Keep the clock and calendar separate. Locales may join them with words
// or punctuation, even when the requested locale is the same.
export function utcParts(t: bigint | number, full = false): [string, string?] {
  if (!t) return ["—"];
  const date = new Date(Number(t) * 1000);
  if (Number.isNaN(date.valueOf())) return ["Outside date range"];
  return [
    date.toLocaleDateString("en-GB", {
      timeZone: "UTC",
      day: "2-digit",
      year: full ? "numeric" : undefined,
      month: "short",
    }),
    date.toLocaleTimeString("en-GB", {
      timeZone: "UTC",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }),
  ];
}
export function timestamp(t: bigint | number, full = false) {
  return utcParts(t, full).join(", ");
}
export function source(d: Deployment) {
  if (import.meta.env.VITE_WALLET_READONLY === "true") throw Error("Read-only console");
  if (liveTestnet) {
    const endpoint = new URL(d.rpc);
    if (
      !isAddress(d.owner) ||
      d.owner === zeroAddress ||
      endpoint.pathname !== "/rpc" ||
      endpoint.username ||
      endpoint.password ||
      endpoint.search ||
      endpoint.hash
    )
      throw Error("Invalid public deployment.");
  }
  const net = network(d.chainId, 31338, Number(import.meta.env.VITE_ANVIL_PORT ?? 8546), d.rpc);
  if (
    ![d.token, d.loom, d.executor].every((v) => isAddress(v) && v !== zeroAddress) ||
    !Number.isSafeInteger(d.fromBlock) ||
    d.fromBlock < 0 ||
    (d.chainId === 31338
      ? !net.demo || !isAddress(d.owner) || d.owner === zeroAddress
      : new URL(d.rpc).protocol !== "https:")
  )
    throw Error("Invalid deployment");
  const { client } = net;
  const api = liveTestnet
    ? ""
    : (import.meta.env.VITE_ENGINE_URL ?? (net.demo ? "http://127.0.0.1:8787" : ""));
  async function load(owner: Address) {
    const vault = await readVault(client, d, owner);
    if (liveTestnet && vault.blockNumber < BigInt(d.fromBlock)) throw Error("RPC is behind deployment.");
    return vault;
  }
  async function observe(owner: Address) {
    const res = await fetch(api + "/v1/status?owner=" + owner, {
      cache: "no-store",
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) throw Error("Worker data unavailable");
    const result: Status = await res.json();
    if (result.chainId !== d.chainId || result.executor.toLowerCase() !== d.executor.toLowerCase())
      throw Error("Engine configuration mismatch");
    return result;
  }
  return { net, d, api, load, observe };
}
export type Source = ReturnType<typeof source>;
export type Snapshot = Awaited<ReturnType<Source["load"]>>;
export type Rule = Snapshot["rules"][number];

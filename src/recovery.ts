import { type Deployment, type Permission, permissionId, validatePermission } from "@relayloom/sdk";
import { type Address, isAddressEqual } from "viem";

// Store only the proposed public fields. A signature is a bearer capability.
export function recovery(d: Deployment, owner: Address) {
  const key = ["relayloom", "unresolved", d.chainId, d.loom.toLowerCase(), owner.toLowerCase()].join(
    ":",
  );
  function read(): Permission | undefined {
    const json = sessionStorage.getItem(key);
    if (!json) return;
    const p: Permission = JSON.parse(json, (_, v) =>
      typeof v === "string" && /^\d+n$/.test(v) ? BigInt(v.slice(0, -1)) : v,
    );
    validatePermission(p, d.loom, d.token);
    if (!isAddressEqual(p.owner, owner)) throw Error("Recovery owner mismatch");
    return p;
  }
  function lock(p: Permission) {
    const prior = read();
    if (prior && permissionId(d.chainId, d.loom, prior) !== permissionId(d.chainId, d.loom, p))
      throw Error("Resolve your earlier signature first.");
    sessionStorage.setItem(
      key,
      JSON.stringify(p, (_, v) => (typeof v === "bigint" ? String(v) + "n" : v)),
    );
  }
  function clear() {
    sessionStorage.removeItem(key);
  }
  return { read, lock, clear };
}

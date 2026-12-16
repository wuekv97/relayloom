import { type Deployment, loomAbi } from "@relayloom/sdk";
import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  http,
  isAddressEqual,
  type PublicClient,
} from "viem";
import type { Status } from "./types.js";

export class PolicyError extends Error {}

export function failure(e: unknown) {
  if (e instanceof PolicyError) return e.message;
  if (e instanceof BaseError) {
    const reason = e.walk((err) => err instanceof ContractFunctionRevertedError);
    if (reason instanceof ContractFunctionRevertedError) return "Contract reverted during simulation";
    return "RPC request failed";
  }
  return "Unavailable dependency";
}

export class Providers {
  readonly providers: Status["providers"];
  readonly clients: PublicClient[];
  private active: number[] = [];
  constructor(
    readonly deployment: Deployment,
    urls: string[],
    timeout = 3500,
  ) {
    this.clients = urls.map((url) =>
      createPublicClient({ transport: http(url, { timeout, retryCount: 0 }), cacheTime: 0 }),
    );
    this.providers = urls.map((_, i) => ({ name: `RPC ${i + 1}`, ok: false, latencyMs: null }));
  }

  async probe() {
    const checks = await Promise.all(
      this.clients.map(async (client, i) => {
        const start = performance.now();
        const d = this.deployment;
        const provider = this.providers[i]!;
        try {
          const [id, head, token] = await Promise.all([
            client.getChainId(),
            client.getBlock({ blockTag: "latest" }),
            client.readContract({ address: d.loom, abi: loomAbi, functionName: "token" }),
          ]);
          if (id !== d.chainId || !isAddressEqual(token, d.token)) throw new Error("RPC mismatch");
          if (d.chainId !== 31338 && Math.abs(Date.now() / 1000 - Number(head.timestamp)) > 120)
            throw new Error("Stale testnet block");
          provider.ok = true;
          return head.number;
        } catch {
          provider.ok = false;
          return -1n;
        } finally {
          provider.latencyMs = Math.round(performance.now() - start);
        }
      }),
    );
    let latest = -1n;
    for (const height of checks) if (height > latest) latest = height;
    this.active = checks
      .flatMap((height, i) => {
        if (height + 2n < latest) this.providers[i]!.ok = false;
        return this.providers[i]!.ok ? [i] : [];
      })
      .sort((a, b) => Number(checks[b]! - checks[a]!));
  }

  async run<T>(operation: (client: PublicClient) => Promise<T>) {
    let last: unknown = new PolicyError("No healthy RPC provider");
    for (const i of this.active) {
      try {
        return await operation(this.clients[i]!);
      } catch (e) {
        if (
          e instanceof PolicyError ||
          (e instanceof BaseError &&
            e.walk((x) => x instanceof ContractFunctionRevertedError) instanceof
              ContractFunctionRevertedError)
        )
          throw e;
        this.providers[i]!.ok = false;
        last = e;
      }
    }
    throw last;
  }
}

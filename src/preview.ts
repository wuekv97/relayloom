import { defineChain } from "viem";
import type { Source } from "./console";
import { capture } from "./preview-data";

/** A historical example. A connected address never selects another vault or worker. */
export async function previewSource(): Promise<Source> {
  const d = { ...capture.deployment, rpc: "" };
  const chain = defineChain({
    id: d.chainId,
    name: "Anvil",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: [d.rpc] } },
  });
  // Fail closed on accidental use of the live-only client interface.
  const client = new Proxy({} as Source["net"]["client"], {
    get() {
      throw Error("RPC is unavailable for this snapshot.");
    },
  });
  return {
    d,
    api: "",
    net: { chain, client, demo: false },
    load: async () => structuredClone(capture.snapshot),
    observe: async () => structuredClone(capture.status),
  };
}

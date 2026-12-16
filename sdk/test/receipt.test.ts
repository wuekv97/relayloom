import assert from "node:assert/strict";
import test from "node:test";
import { type PublicClient, type WalletClient, zeroAddress, zeroHash } from "viem";
import { relayloom } from "../src/index.js";

test("a successful cancellation receipt cannot confirm an intended action", async () => {
  const d = {
    owner: zeroAddress,
    executor: zeroAddress,
    chainId: 31338,
    loom: zeroAddress,
    token: zeroAddress,
    rpc: "",
    fromBlock: 1,
  };
  for (const reason of ["cancelled", "replaced", "repriced"] as const) {
    const receipt = { status: "success" };
    const client = {
      async waitForTransactionReceipt({
        onReplaced,
      }: {
        onReplaced: (event: { reason: string }) => void;
      }) {
        onReplaced({ reason });
        return receipt;
      },
    } as unknown as PublicClient;
    const action = relayloom(d, client, {} as WalletClient, zeroAddress);
    if (reason === "repriced") assert.equal(await action.wait(zeroHash), receipt);
    else await assert.rejects(action.wait(zeroHash), { code: "receipt" });
  }
});

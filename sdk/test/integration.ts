import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:net";
import test from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { type Address, createPublicClient, createWalletClient, defineChain, type Hex, http } from "viem";
import {
  createPermission,
  decodeEvents,
  discover,
  loomAbi,
  permissionId,
  relayloom,
  tokenAbi,
} from "../src/index.js";

function bytecode(name: string): Hex {
  return JSON.parse(readFileSync(`../contracts/out/${name}.sol/${name}.json`, "utf8")).bytecode.object;
}
test("real Anvil signatures, receipts, token transfers and replay rejection", async (t) => {
  const temp = createServer();
  await new Promise<void>((resolve) => temp.listen(0, "127.0.0.1", resolve));
  const addr = temp.address();
  assert.ok(addr && typeof addr !== "string");
  await new Promise<void>((resolve) => temp.close(() => resolve()));
  const rpc = `http://127.0.0.1:${addr.port}`;
  const anvil = spawn("anvil", ["--port", String(addr.port), "--chain-id", "31338", "--silent"], {
    detached: true,
    stdio: "ignore",
  });
  t.after(() => {
    if (anvil.pid && anvil.exitCode === null) process.kill(-anvil.pid, "SIGTERM");
  });
  const chain = defineChain({
    id: 31338,
    name: "Anvil",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: [rpc] } },
  });
  const transport = http(rpc, { retryCount: 0 });
  const client = createPublicClient({ chain, transport, pollingInterval: 100 });
  const wallet = createWalletClient({ chain, transport });
  for (let i = 0; i < 80; i++) {
    if (anvil.exitCode !== null) throw new Error("Anvil startup failed");
    if ((await client.getChainId().catch(() => 0)) === 31338) break;
    await sleep(100);
  }
  const [owner, executor, a, b] = await wallet.getAddresses();
  const { contractAddress: token } = await client.waitForTransactionReceipt({
    hash: await wallet.deployContract({ account: owner, abi: tokenAbi, bytecode: bytecode("DemoUSD") }),
  });
  assert.ok(token);
  const { contractAddress: loom } = await client.waitForTransactionReceipt({
    hash: await wallet.deployContract({
      account: owner,
      abi: loomAbi,
      bytecode: bytecode("Loom"),
      args: [token],
    }),
  });
  assert.ok(loom);
  const d = { owner, executor, chainId: chain.id, token, loom, rpc, fromBlock: 0 };
  assert.deepEqual(await discover(client, d), {
    token: await client.readContract({ address: loom, abi: loomAbi, functionName: "token" }),
    loom,
    fromBlock: 0n,
  });
  await assert.rejects(discover(client, { ...d, chainId: 1 }), { code: "network" });
  const user = relayloom(d, client, wallet, owner);
  const worker = relayloom(d, client, wallet, executor);
  await user.wait(await user.createVault());
  await user.wait(
    await wallet.writeContract({
      address: token,
      abi: tokenAbi,
      account: owner,
      functionName: "faucet",
      args: [200n],
    }),
  );
  await user.wait(await user.approve(100n));
  await user.wait(await user.deposit(100n));
  const start = (await client.getBlock()).timestamp;
  const p = createPermission(d, {
    owner,
    executor,
    recipients: [a, b],
    amounts: [8n, 7n],
    minBalance: 0n,
    limit: 30n,
    start,
    end: start + 100n,
    interval: 5n,
  });
  const signature = await user.sign(p);
  const id = permissionId(chain.id, loom, p);
  assert.equal(
    await client.readContract({ address: loom, abi: loomAbi, functionName: "digest", args: [p] }),
    id,
  );
  const receipt = await user.wait(await worker.activate(p, signature));
  assert.equal(decodeEvents(loom, receipt.logs)[0].eventName, "Activated");
  assert.deepEqual(await user.ids(owner), [id]);
  assert.deepEqual((await worker.permission(id)).amounts, p.amounts);
  await assert.rejects(worker.activate(p, signature), { code: "revert", message: "NonceUsed" });
  await assert.rejects(user.simulate(id, start), { code: "revert", message: "Unauthorized" });
  await worker.simulate(id, start);
  await worker.wait(await worker.execute(id, start));
  await assert.rejects(worker.execute(id, start), { code: "revert", message: "WrongSlot" });
  const balance = (user: Address) =>
    client.readContract({ address: token, abi: tokenAbi, functionName: "balanceOf", args: [user] });
  assert.equal(await balance(a), 8n);
  assert.equal(await balance(b), 7n);
  await user.wait(await user.revoke(id));
  const [slot, spent, revoked] = await user.status(id);
  assert.equal(spent, 15n);
  assert.ok(revoked);
  await assert.rejects(worker.simulate(id, slot), { code: "revert", message: "Inactive" });
  await user.wait(await user.withdraw(85n));
  assert.deepEqual(await user.vault(owner), [true, 0n]);
  assert.equal(await balance(owner), 185n);
  await user.wait(await user.invalidateNonce(123n));
});

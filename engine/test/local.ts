import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:net";
import { setTimeout as wait } from "node:timers/promises";
import {
  type Deployment,
  loomAbi,
  type Permission,
  permissionId,
  relayloom,
  tokenAbi,
} from "@relayloom/sdk";
import {
  createPublicClient,
  createTestClient,
  createWalletClient,
  defineChain,
  type Hash,
  type Hex,
  http,
} from "viem";
import { scan } from "../src/indexer.js";
import { Providers } from "../src/rpc.js";
import { database, Store } from "../src/store.js";
import { Worker } from "../src/worker.js";

export async function port() {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test port available");
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return address.port;
}

export async function local(chainId = 31338) {
  const tcp = await port();
  const arch = process.arch === "x64" ? "amd64" : process.arch;
  const executable = `../node_modules/@foundry-rs/anvil-${process.platform}-${arch}/bin/anvil`;
  const processNode = spawn(
    executable,
    ["--silent", "--chain-id", String(chainId), "--port", String(tcp)],
    {
      stdio: "ignore",
    },
  );
  const pool = database();
  const close = async () => {
    processNode.kill();
    await pool.end();
  };
  try {
    const url = `http://127.0.0.1:${tcp}`;
    const chain = defineChain({
      id: chainId,
      name: "Anvil",
      nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
      rpcUrls: { default: { http: [url] } },
    });
    const config = { chain, transport: http(url, { retryCount: 0 }), cacheTime: 0, pollingInterval: 25 };
    const client = createPublicClient(config);
    const dev = createTestClient({ ...config, mode: "anvil" });
    const wallet = createWalletClient(config);
    for (let i = 0; i < 100; i++) {
      if ((await client.getChainId().catch(() => 0)) === chainId) break;
      await wait(30);
    }
    const accounts = await wallet.getAddresses();
    const owner = accounts[0]!,
      executor = accounts[1]!,
      recipient = accounts[2]!;
    const bytecode = (name: string): Hex =>
      JSON.parse(readFileSync(`../contracts/out/${name}.sol/${name}.json`, "utf8")).bytecode.object;
    const receipt = async (hash: Hash) => client.waitForTransactionReceipt({ hash });
    const token = (
      await receipt(
        await wallet.deployContract({ account: owner, abi: tokenAbi, bytecode: bytecode("DemoUSD") }),
      )
    ).contractAddress!;
    const deployed = await receipt(
      await wallet.deployContract({
        account: owner,
        abi: loomAbi,
        bytecode: bytecode("Loom"),
        args: [token],
      }),
    );
    const d: Deployment = {
      loom: deployed.contractAddress!,
      token,
      owner,
      executor,
      rpc: url,
      fromBlock: Number(deployed.blockNumber),
      chainId: chain.id,
    };
    const sdk = relayloom(d, client, wallet, owner);
    await receipt(
      await wallet.writeContract({
        address: token,
        abi: tokenAbi,
        functionName: "faucet",
        args: [1000000000n],
        account: owner,
      }),
    );
    await sdk.wait(await sdk.createVault());
    await sdk.wait(await sdk.approve(1000000000n));
    await sdk.wait(await sdk.deposit(1000000000n));
    const db = new Store(pool, `test:${tcp}`, `signer:${tcp}`);
    await db.migrate();
    const providers = new Providers(d, [url]);
    await providers.probe();
    const policy = { maxGas: 1000000n, maxFee: 50000000000n, replaceSeconds: 5 };
    const worker = new Worker(db, providers, policy);
    let nonce = 0n;
    const now = async () => (await client.getBlock()).timestamp;
    async function register(changes: Partial<Permission> = {}) {
      const start = await now();
      const permission: Permission = {
        token,
        owner,
        executor,
        start,
        end: start + 3600n,
        interval: 0n,
        limit: 10n,
        recipients: [recipient],
        amounts: [10n],
        minBalance: 0n,
        nonce: ++nonce,
        ...changes,
      };
      await sdk.wait(await sdk.activate(permission, await sdk.sign(permission)));
      return permissionId(chain.id, d.loom, permission);
    }
    const sync = () => scan({ store: db, manifest: d, chain: client, depth: 2, owners: [] });
    async function next() {
      const job = await db.lease(Number(await now()));
      if (!job) throw new Error("Expected eligible job");
      return job;
    }
    async function resetTimer() {
      await pool.query("update outbox set retry_at=now() where scope=$1", [db.scope]);
      await pool.query("update jobs set retry_at=now() where scope=$1", [db.scope]);
    }
    async function job(id: Hash) {
      const found = (await db.status(Number(await client.getBlockNumber()))).jobs.find(
        (row) => row.id === id,
      );
      if (!found) throw new Error("Missing indexed grant");
      return found;
    }
    return {
      db,
      client,
      dev,
      wallet,
      d,
      recipient,
      providers,
      worker,
      policy,
      register,
      sdk,
      now,
      close,
      sync,
      next,
      resetTimer,
      job,
    };
  } catch (e) {
    await close();
    throw e;
  }
}

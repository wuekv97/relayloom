import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import {
  type Deployment,
  loomAbi,
  type Permission,
  permissionId,
  tokenAbi,
  typedPermission,
} from "@relayloom/sdk";
import {
  type Account,
  type Address,
  createPublicClient,
  createWalletClient,
  defineChain,
  type Hash,
  type Hex,
  http,
  isAddress,
  zeroAddress,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { arbitrumSepolia, baseSepolia } from "viem/chains";

const localPort = Number(process.env.RELAYLOOM_RPC_PORT ?? 8546);
if (!Number.isSafeInteger(localPort) || localPort < 1024 || localPort > 65535)
  throw new Error("Invalid local port");
const local = defineChain({
  id: 31338,
  name: "Anvil",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [`http://127.0.0.1:${localPort}`] } },
});
const target = process.argv[2] ?? "local";
async function deploy() {
  const chain =
    target === "local"
      ? local
      : target === "base-sepolia"
        ? baseSepolia
        : target === "arbitrum-sepolia"
          ? arbitrumSepolia
          : undefined;
  if (!chain) throw new Error("Expected local, base-sepolia or arbitrum-sepolia");
  const demo = chain.id === local.id;
  const rpc = chain.rpcUrls.default.http[0];
  const endpoint = demo ? rpc : (process.env.DEPLOY_RPC ?? rpc);
  if (!demo) {
    if (process.env.CONFIRM_TESTNET !== target) throw new Error("Confirm chosen testnet explicitly");
    if (existsSync(`deployments/${target}.json`))
      throw new Error("Archive the existing deployment manifest before redeploying");
    if (!URL.canParse(endpoint) || new URL(endpoint).protocol !== "https:")
      throw new Error("Use HTTPS for testnet RPC");
  }
  const transport = http(endpoint);
  const client = createPublicClient({ chain, transport, pollingInterval: demo ? 200 : 3000 });
  const wallet = createWalletClient({ chain, transport });
  if ((await client.getChainId()) !== chain.id) throw new Error("Wrong network");

  let signer: Address | Account;
  let executor: Address;
  let recipients: Address[] = [];
  if (demo) {
    const accounts = await wallet.getAddresses();
    if (accounts.length < 10) throw new Error("Start Anvil with at least 10 accounts");
    [signer, executor, ...recipients] = accounts;
  } else {
    const path = process.env.TESTNET_DEPLOYER_KEY_FILE;
    const key = path && readFileSync(path, "utf8").trim();
    if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key))
      throw new Error("A dedicated funded testnet deployer is required");
    const worker = process.env.TESTNET_EXECUTOR;
    if (!worker || !isAddress(worker) || worker === zeroAddress) throw new Error("Set TESTNET_EXECUTOR");
    executor = worker;
    signer = privateKeyToAccount(key as Hex);
    if (signer.address.toLowerCase() === executor.toLowerCase())
      throw new Error("Use a distinct executor");
  }
  const owner = typeof signer === "string" ? signer : signer.address;
  if (!demo && (await client.getBalance({ address: owner })) === 0n)
    throw new Error("Deployer needs test ETH");

  function bytecode(name: string): Hex {
    const artifact = JSON.parse(readFileSync(`contracts/out/${name}.sol/${name}.json`, "utf8"));
    return artifact.bytecode.object;
  }
  async function wait(hash: Hash) {
    const receipt = await client.waitForTransactionReceipt({
      hash,
      confirmations: demo ? 1 : 3,
      timeout: 180000,
    });
    if (receipt.status !== "success") throw new Error(`Reverted: ${hash}`);
    return receipt;
  }
  const tokenTx = await wait(
    await wallet.deployContract({ account: signer, abi: tokenAbi, bytecode: bytecode("DemoUSD") }),
  );
  const token = tokenTx.contractAddress;
  if (!token) throw new Error("Token creation failed");
  console.log("DemoUSD", token, tokenTx.transactionHash);
  const loomTx = await wait(
    await wallet.deployContract({
      account: signer,
      abi: loomAbi,
      bytecode: bytecode("Loom"),
      args: [token],
    }),
  );
  const loom = loomTx.contractAddress;
  if (!loom) throw new Error("Loom creation failed");
  console.log("Loom", loom, loomTx.transactionHash);
  if (
    (await client.readContract({ address: loom, abi: loomAbi, functionName: "token" })).toLowerCase() !==
    token.toLowerCase()
  )
    throw new Error("Deployment mismatch");
  const deployment: Deployment = {
    chainId: chain.id,
    rpc,
    owner,
    executor,
    token,
    loom,
    fromBlock: Number(loomTx.blockNumber),
  };

  if (demo) {
    const vault = { account: owner, address: loom, abi: loomAbi } as const;
    const asset = { account: owner, address: token, abi: tokenAbi } as const;
    const unit = 10n ** 6n;
    await wait(await wallet.writeContract({ ...asset, functionName: "faucet", args: [40_000n * unit] }));
    await wait(await wallet.writeContract({ ...vault, functionName: "createVault" }));
    await wait(
      await wallet.writeContract({ ...asset, functionName: "approve", args: [loom, 25_000n * unit] }),
    );
    await wait(
      await wallet.writeContract({ ...vault, functionName: "deposit", args: [25_000n * unit] }),
    );
    const now = (await client.getBlock()).timestamp;
    const day = 86400n;
    // Each entry is signed by Anvil, registered and, when indicated, actually settled.
    const seeds = [
      { amounts: [850n], interval: day * 7n, runs: 12n, action: "execute" },
      { amounts: [375n, 425n, 650n], interval: day * 30n, runs: 6n, action: "execute" },
      { amounts: [98n], interval: day, runs: 10n, threshold: 15000n, action: "execute" },
      { amounts: [1200n], interval: 0n, runs: 1n, action: "execute" },
      { amounts: [60n], interval: 3600n, runs: 24n, action: "revoke" },
      { amounts: [750n], interval: 0n, runs: 1n, delay: day * 2n },
      { amounts: [125n], interval: day, runs: 12n, threshold: 30000n, delay: day },
      { amounts: [12n], interval: 120n, runs: 120n },
    ];
    for (const [i, seed] of seeds.entries()) {
      const p: Permission = {
        token,
        owner,
        executor,
        nonce: BigInt(i + 1),
        recipients: seed.amounts.map((_, j) => recipients[(i + j) % recipients.length]),
        amounts: seed.amounts.map((n) => n * unit),
        limit: seed.amounts.reduce((sum, n) => sum + n, 0n) * unit * seed.runs,
        minBalance: (seed.threshold ?? 0n) * unit,
        start: now + (seed.delay ?? 0n),
        end: now + 365n * day,
        interval: seed.interval,
      };
      const id = permissionId(chain.id, loom, p);
      const signature = await wallet.signTypedData({
        account: owner,
        ...typedPermission(chain.id, loom, p),
      });
      await wait(
        await wallet.writeContract({ ...vault, functionName: "activate", args: [p, signature] }),
      );
      if (seed.action === "execute")
        await wait(
          await wallet.writeContract({
            ...vault,
            account: executor,
            functionName: "execute",
            args: [id, p.start],
          }),
        );
      if (seed.action === "revoke")
        await wait(await wallet.writeContract({ ...vault, functionName: "revoke", args: [id] }));
    }
  }
  const directory = demo ? "public" : "deployments";
  mkdirSync(directory, { recursive: true });
  const path = demo ? "public/deployment.json" : `deployments/${target}.json`;
  writeFileSync(path, JSON.stringify(deployment, null, 2) + "\n");
  console.log("Saved", path);
}
try {
  await deploy();
} catch (error) {
  // Avoid printing endpoint URLs, traces and signed transaction payloads on a remote network.
  if (target === "local") throw error;
  console.error(
    error instanceof Error && error.name === "Error" && !("code" in error)
      ? error.message
      : "Testnet deployment failed. Inspect chain, funding, secret files and transaction receipts privately.",
  );
  process.exitCode = 1;
}

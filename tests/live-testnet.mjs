// Exercise a built public console against a fresh loopback chain. Browser traffic
// is intercepted under a reserved origin. No real wallet or remote RPC is used.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, expect } from "@playwright/test";
import { loomAbi, tokenAbi } from "@relayloom/sdk";
import { createPublicClient, createWalletClient, defineChain, http, parseEther, toHex } from "viem";

const dist = resolve(process.argv[2] ?? "dist");
const field = process.argv[3] === "fieldnet";
const id = field ? 827449 : 84532;
const symbol = field ? "TETH" : "ETH";
const name = field ? "Fieldnet Testnet" : "Base Sepolia";
const origin = "https://relayloom.invalid";
const assets = await readdir(resolve(dist, "assets"));
assert(!assets.some((a) => a.startsWith("preview-")));
assert(!(await readdir(dist)).includes("deployment.json"));
const port = await new Promise((r) => {
  const listener = createServer().listen(0, "127.0.0.1", () => {
    const n = listener.address().port;
    listener.close(() => r(n));
  });
});
const rpc = "http://127.0.0.1:" + port;
const chain = defineChain({
  id,
  name,
  nativeCurrency: { name: "Test Ether", symbol, decimals: 18 },
  rpcUrls: { default: { http: [rpc] } },
});
const anvil = spawn(
  resolve("node_modules/.bin/anvil"),
  ["--silent", "--host", "127.0.0.1", "--port", String(port), "--chain-id", String(id)],
  { stdio: "ignore" },
);
const publicRpc = createPublicClient({
  chain,
  transport: http(rpc, { retryCount: 0 }),
  cacheTime: 0,
  pollingInterval: 100,
});
const wallet = createWalletClient({ chain, transport: http(rpc, { retryCount: 0 }) });
const browser = await chromium.launch();
try {
  for (let tries = 0; tries < 80; tries++) {
    if (await publicRpc.getChainId().catch(() => 0)) break;
    await delay(50);
  }
  assert.equal(anvil.exitCode, null);
  assert.equal(await publicRpc.getChainId(), id);
  assert.match(await publicRpc.request({ method: "web3_clientVersion" }), /anvil/i);
  const [owner, executor, user, payee] = await wallet.getAddresses();
  const receipt = async (hash) => {
    const tx = await publicRpc.waitForTransactionReceipt({ hash, timeout: 6000 });
    assert.equal(tx.status, "success");
    return tx;
  };
  const deploy = async (label, abi, args = []) => {
    const artifact = JSON.parse(
      await readFile("contracts/out/" + label + ".sol/" + label + ".json", "utf8"),
    );
    return receipt(
      await wallet.deployContract({ account: owner, abi, args, bytecode: artifact.bytecode.object }),
    );
  };
  const token = (await deploy("DemoUSD", tokenAbi)).contractAddress;
  const deployed = await deploy("Loom", loomAbi, [token]);
  const loom = deployed.contractAddress;
  await receipt(
    await wallet.writeContract({
      address: loom,
      account: owner,
      abi: loomAbi,
      functionName: "createVault",
    }),
  );
  const manifest = {
    chainId: id,
    owner,
    executor,
    token,
    loom,
    rpc: origin + "/rpc",
    fromBlock: Number(deployed.blockNumber),
  };
  if (field) await publicRpc.request({ method: "anvil_setBalance", params: [user, "0x0"] });
  const page = await browser.newPage({ viewport: { width: field ? 390 : 1440, height: 930 } });
  page.setDefaultTimeout(7500);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const methods = [];
  let claims = 0;
  let valid = true;
  const perform = async ({ method, params }) => {
    if (
      !/^eth_(?:getBalance|chainId|getBlockByNumber|getBlockByHash|blockNumber|call|estimateGas|getTransactionReceipt|getTransactionByHash)$/.test(
        method,
      )
    )
      throw Error("Unexpected RPC: " + method);
    return publicRpc.request({ method, params });
  };
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url()),
      path = url.pathname;
    if (url.origin === origin) {
      if (
        path === "/" ||
        path === "/console" ||
        path === "/mark.svg" ||
        (path.startsWith("/assets/") && assets.includes(path.slice(8)))
      )
        return route.fulfill({
          path: resolve(
            dist,
            path === "/" ? "about.html" : path === "/console" ? "index.html" : path.slice(1),
          ),
        });
      if (path === "/deployment.json")
        return route.fulfill({ json: valid ? manifest : { ...manifest, chainId: 1 } });
      if (path === "/v1/status") {
        const account = url.searchParams.get("owner")?.toLowerCase();
        assert([user.toLowerCase(), owner.toLowerCase()].includes(account));
        return route.fulfill({
          json: {
            chainId: id,
            executor,
            head: Number(await publicRpc.getBlockNumber()),
            sponsored: false,
            workers: 1,
            queued: 0,
            pending: 0,
            retries: 0,
            dead: 0,
            jobs: [],
            providers: [],
            latencyMs: null,
          },
        });
      }
      if (path === "/faucet" && field) {
        assert.equal(route.request().method(), "POST");
        assert.equal(route.request().postDataJSON().address.toLowerCase(), user.toLowerCase());
        assert.equal(claims++, 0);
        const hash = await wallet.sendTransaction({
          account: owner,
          to: user,
          value: parseEther("0.02"),
        });
        return route.fulfill({ json: { hash } });
      }
      if (path === "/rpc") {
        const body = route.request().postDataJSON();
        const call = async (input) => {
          try {
            return { id: input.id, jsonrpc: "2.0", result: await perform(input) };
          } catch (e) {
            errors.push(e.message);
            return { id: input.id, jsonrpc: "2.0", error: { code: -32603, message: "Test RPC error" } };
          }
        };
        return route.fulfill({
          json: Array.isArray(body) ? await Promise.all(body.map(call)) : await call(body),
        });
      }
    }
    errors.push("Unexpected request " + url);
    return route.abort();
  });
  await page.exposeFunction("walletAction", async ({ method, params }) => {
    methods.push(method);
    assert(["eth_sendTransaction", "eth_signTypedData_v4"].includes(method));
    const sender = method === "eth_sendTransaction" ? params[0].from : params[0];
    assert.equal(sender.toLowerCase(), user.toLowerCase());
    return publicRpc.request({ method, params });
  });
  await page.addInitScript(
    ({ account, expected, field, symbol }) => {
      let added = !field,
        switched = false;
      const methods = [];
      Object.assign(window, {
        methods,
        ethereum: {
          on() {},
          removeListener() {},
          request: async ({ method, params }) => {
            methods.push(method);
            if (["eth_accounts", "eth_requestAccounts"].includes(method)) return [account];
            if (method === "eth_chainId") return switched ? expected : "0x1";
            if (method === "wallet_addEthereumChain") {
              if (
                params[0].chainId !== expected ||
                params[0].rpcUrls[0] !== location.origin + "/rpc" ||
                params[0].nativeCurrency.symbol !== symbol
              )
                throw Error("Unexpected chain details");
              added = true;
              return null;
            }
            if (method === "wallet_switchEthereumChain") {
              if (params[0].chainId !== expected) throw Error("Wrong target");
              if (!added) throw Object.assign(Error("Chain unavailable"), { code: 4902 });
              switched = true;
              return null;
            }
            if (!switched) throw Error("Wrong network");
            return window.walletAction({ method, params });
          },
        },
      });
    },
    { account: user, expected: toHex(id), field, symbol },
  );
  const button = (name) => page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog");
  const confirm = async (label) => {
    await button(label).click();
    await expect(dialog).toContainText("Transaction confirmed", { timeout: 12000 });
    if (!field) await expect(dialog.locator("a[href*='/tx/']")).toHaveCount(1);
    await button("Close").click();
  };
  const go = async (name) =>
    page.getByRole("navigation").getByRole("button", { name, exact: true }).click();
  await page.goto(origin + "/console");
  await expect(page.locator("footer")).toContainText("Read only");
  await expect(page.locator(".balance")).toContainText("Operator test vault");
  assert.deepEqual(await page.evaluate(() => window.methods), []);
  for (const name of [
    "Overview",
    "Automations",
    "Vault",
    "Executions",
    "Infrastructure",
    "Developers",
  ]) {
    await go(name);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name);
  }
  await page.goto(origin + "/");
  await page.getByRole("link", { name: "Connect wallet" }).click();
  await expect(dialog).toContainText(name);
  await expect(button("Use local wallet")).toHaveCount(0);
  assert.deepEqual(await page.evaluate(() => window.methods), []);
  await button("Browser wallet").click();
  await expect(page.locator("footer")).toContainText("Connected", { timeout: 8000 });
  assert.equal((await page.evaluate(() => window.methods)).includes("wallet_addEthereumChain"), field);
  if (field) {
    await button("Get test gas").click();
    await expect(page.locator(".claim-status")).toContainText("confirmed");
    await expect(page.locator(".network-wallet")).toContainText("0.0200 TETH");
  }
  await button("Create vault").first().click();
  await confirm("Confirm create vault");
  await go("Vault");
  await button("Mint test tokens").click();
  await page.getByLabel("Amount in dUSD").fill("25");
  await confirm("Confirm mint");
  await button("Deposit").click();
  await page.getByLabel("Amount in dUSD").fill("20");
  await confirm("Confirm deposit");
  await button("New automation").click();
  await page.getByLabel("Recipient 1").fill(payee);
  await page.getByLabel("Amount · dUSD").fill("1.5");
  await page.getByLabel("Total limit").fill("6");
  await page.getByLabel("Start delay").fill("0");
  await expect(button("Review permission")).toBeDisabled();
  await page.getByLabel("Execution access").selectOption("any");
  await button("Review permission").click();
  await confirm("Sign & activate");
  await go("Automations");
  await page.locator("button.rule").first().click();
  await confirm("Run payment");
  assert.equal(
    await publicRpc.readContract({
      address: token,
      abi: tokenAbi,
      functionName: "balanceOf",
      args: [payee],
    }),
    1500000n,
  );
  await page.locator("button.rule").first().click();
  await confirm("Revoke permanently");
  await go("Vault");
  await button("Withdraw").click();
  await page.getByLabel("Amount in dUSD").fill("18.5");
  await confirm("Confirm withdraw");
  assert.equal(
    (
      await publicRpc.readContract({ address: loom, abi: loomAbi, functionName: "vaults", args: [user] })
    )[1],
    0n,
  );
  assert.equal(methods.filter((m) => m === "eth_signTypedData_v4").length, 1);
  assert.equal(methods.filter((m) => m === "eth_sendTransaction").length, 8);
  assert.equal(claims, Number(field));
  valid = false;
  await page.reload();
  await expect(page.getByRole("heading", { name: "Console offline" })).toBeVisible();
  assert.deepEqual(errors, []);
  console.log(name + ": live console passed on isolated Anvil");
} finally {
  await browser.close();
  anvil.kill("SIGTERM");
}

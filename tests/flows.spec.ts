import { randomBytes } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { type Deployment, loomAbi, tokenAbi } from "@relayloom/sdk";
import { createPublicClient, createWalletClient, getAddress, type Hash, http } from "viem";
import type { Status } from "../engine/src/types";

const rpc = `http://127.0.0.1:${process.env.VITE_ANVIL_PORT ?? process.env.RELAYLOOM_RPC_PORT ?? 8546}`;
const api = process.env.VITE_ENGINE_URL ?? "http://127.0.0.1:8787";
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const short = (hash: Hash) => `${hash.slice(0, 6)}…${hash.slice(-4)}`;
const recipient = () => getAddress(`0x${randomBytes(20).toString("hex")}`);

test("browser with no extension stays disconnected and explains recovery", async ({ page }) => {
  await page.goto("/");
  await button(page, "Connect wallet").click();
  await expect(button(page, "Browser wallet")).toHaveCount(0);
  await button(page, "Scan again").click();
  await expect(page.getByRole("dialog")).toContainText("No browser wallet detected");
  await page.keyboard.press("Escape");
  await expect(button(page, "Connect wallet")).toBeVisible();
});

test("injected Anvil wallet funds, signs, executes, inspects, revokes and withdraws", async ({
  page,
  baseURL,
}) => {
  // The wallet mediates only Anvil methods. A separate unlocked account keeps the
  // seeded overview unchanged and allows the same suite to run more than once.
  expect(new URL(baseURL!).hostname).toMatch(/^(127\.0\.0\.1|localhost)$/);
  const client = createPublicClient({ transport: http(rpc), cacheTime: 0 });
  const wallet = createWalletClient({ transport: http(rpc) });
  const owner = (await wallet.getAddresses())[6]!;
  const d: Deployment = await (await page.request.get("/deployment.json")).json();
  expect(await client.getChainId()).toBe(31338);
  expect(d.chainId).toBe(31338);
  expect(owner).toBeDefined();
  expect((await page.request.get(`${api}/health`)).ok()).toBeTruthy();
  await page.addInitScript(
    ({ account, rpc }) => {
      let connected = false;
      let id = 0;
      const methods: string[] = [];
      Object.defineProperty(window, "walletMethods", { value: methods });
      Object.defineProperty(window, "ethereum", {
        value: {
          on() {},
          removeListener() {},
          async request({ method, params }: { method: string; params?: unknown[] }) {
            methods.push(method);
            if (method === "eth_accounts" || method === "eth_requestAccounts") return [account];
            if (method === "eth_chainId" && !connected) return "0x1";
            if (method === "wallet_switchEthereumChain") {
              if (Number((params?.[0] as { chainId: string } | undefined)?.chainId) !== 31338)
                throw Error("Local network only");
              connected = true;
              return null;
            }
            if (!["eth_chainId", "eth_signTypedData_v4", "eth_sendTransaction"].includes(method))
              throw Error("Unexpected wallet method");
            const first = params?.[0];
            if (
              method !== "eth_chainId" &&
              String(
                typeof first === "string" ? first : (first as { from: string }).from,
              ).toLowerCase() !== account.toLowerCase()
            )
              throw Error("Unexpected owner");
            const reply = await fetch(rpc, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ id: ++id, jsonrpc: "2.0", method, params }),
            });
            const { error, result } = await reply.json();
            if (error) throw Error(error.message);
            return result;
          },
        },
      });
    },
    { account: owner, rpc },
  );
  const contract = { address: d.loom, abi: loomAbi } as const;
  const vault = () => client.readContract({ ...contract, functionName: "vaults", args: [owner] });
  const balance = (user: Hash) =>
    client.readContract({ address: d.token, abi: tokenAbi, functionName: "balanceOf", args: [user] });
  const status = (id: Hash) => client.readContract({ ...contract, functionName: "status", args: [id] });
  const dialog = page.getByRole("dialog");
  const go = (name: string) =>
    page.getByRole("navigation").getByRole("button", { name, exact: true }).click();
  const confirm = async (name: string) => {
    await button(page, name).click();
    await expect(dialog).toContainText("Transaction confirmed");
    await button(page, "Close").click();
    await expect(dialog).toBeHidden();
  };
  await page.goto("/");
  await button(page, "Connect wallet").click();
  await button(page, "Browser wallet").click();
  await go("Vault");
  await expect(page.getByText(owner, { exact: true })).toBeVisible();
  const [created, initial] = await vault();
  if (!created) {
    await page.getByRole("button", { name: "Create vault", exact: true }).first().click();
    await confirm("Confirm create vault");
    expect((await vault())[0]).toBe(true);
  }
  const transfer = async (name: string, amount: string) => {
    await button(page, name === "Mint" ? "Mint test tokens" : name).click();
    await dialog.getByLabel("Amount in dUSD").fill("0.0000001");
    await expect(button(page, `Confirm ${name.toLowerCase()}`)).toBeDisabled();
    await dialog.getByLabel("Amount in dUSD").fill(amount);
    await confirm(`Confirm ${name.toLowerCase()}`);
  };
  const before = await balance(owner);
  await transfer("Mint", "10");
  await transfer("Deposit", "10");
  expect((await vault())[1]).toBe(initial + 10000000n);
  expect(await balance(owner)).toBe(before);
  const payee = recipient();
  const configure = async (mode: string) => {
    await button(page, "New automation").click();
    await dialog.getByLabel("Automation type").selectOption({ label: mode });
    await dialog.getByLabel("Recipient 1").fill(payee);
    await dialog.getByLabel("Amount · dUSD").fill("1.25");
    const batch = mode === "Treasury distribution";
    if (batch) {
      await button(page, "Add recipient").click();
      await dialog.getByLabel("Recipient 2").fill(recipient());
      await dialog.getByLabel("Amount · dUSD").last().fill("0.75");
    }
    const waiting = mode === "Conditional payment";
    if (waiting) await dialog.getByLabel("Minimum vault balance").fill("10000000");
    if (mode !== "One-time transfer") await dialog.getByLabel("Total limit").fill("4");
    await dialog.getByLabel("Start delay").fill(mode === "Recurring payment" ? "3600" : "0");
    await button(page, "Review permission").click();
    await expect(dialog).toContainText("EIP-712");
    await expect(dialog).toContainText(payee);
    const id = (await dialog.getByText(/^ID · 0x/).innerText()).match(/0x[0-9a-f]{64}/)?.[0] as Hash;
    expect(id).toBeTruthy();
    await confirm("Sign & activate");
    const p = await client.readContract({ ...contract, functionName: "permission", args: [id] });
    expect(p.owner.toLowerCase()).toBe(owner.toLowerCase());
    expect(p.recipients.length).toBe(batch ? 2 : 1);
    return id;
  };
  const observe = async (id: Hash) => {
    const data: Status = await (await page.request.get(`${api}/v1/status?owner=${owner}`)).json();
    return data.jobs.find((j) => j.id === id);
  };
  const once = await configure("One-time transfer");
  await expect.poll(async () => (await observe(once))?.state, { timeout: 30000 }).toBe("finalized");
  expect(await status(once)).toEqual([0n, 1250000n, false]);
  expect(await balance(payee)).toBe(1250000n);
  await go("Executions");
  await page
    .getByRole("button")
    .filter({ hasText: short(once) })
    .first()
    .click();
  await expect(dialog).toContainText("State transitions");
  await expect(dialog).toContainText("finalized");
  await expect(dialog).toContainText("Gas used");
  await button(page, "Close").click();
  await go("Automations");
  for (const mode of ["Treasury distribution", "Conditional payment", "Recurring payment"]) {
    const id = await configure(mode);
    if (mode === "Treasury distribution") {
      await expect.poll(async () => (await status(id))[1]).toBe(2000000n);
      expect(await balance(payee)).toBe(2500000n);
    }
    if (mode === "Conditional payment")
      await expect.poll(async () => (await observe(id))?.state).toBe("waiting");
    await page.getByRole("searchbox").fill(id);
    await page
      .getByRole("button")
      .filter({ hasText: short(id) })
      .click();
    await confirm("Revoke permanently");
    expect((await status(id))[2]).toBe(true);
    await page.getByRole("searchbox").clear();
  }
  expect((await vault())[1]).toBe(initial + 6750000n);
  await go("Vault");
  await transfer("Withdraw", "6.75");
  expect((await vault())[1]).toBe(initial);
  expect(await balance(owner)).toBe(before + 6750000n);
  const methods = await page.evaluate(() => Reflect.get(window, "walletMethods") as string[]);
  expect(methods).toContain("wallet_switchEthereumChain");
  expect(methods.filter((m) => m === "eth_signTypedData_v4")).toHaveLength(4);
});

// Both adapters are announced, but the only one that can sign is deliberately
// different from window.ethereum. All wallet requests remain on isolated Anvil.
async function announceProviders(page: Page, interruptSignature = false) {
  const d: Deployment = await (await page.request.get("/deployment.json")).json();
  expect(d.chainId).toBe(31338);
  const local = createPublicClient({ transport: http(rpc) });
  expect(await local.getChainId()).toBe(31338);
  // Keep the seeded wallet balance intact. Only the interrupted (signature-only)
  // flow needs its existing vault, while the mint uses an independent account.
  const owner = interruptSignature
    ? d.owner
    : (await createWalletClient({ transport: http(rpc) }).getAddresses())[7]!;
  expect(owner).toBeDefined();
  await page.addInitScript(
    ({ account, rpc, interruptSignature }) => {
      const selected: string[] = [];
      const ignored: string[] = [];
      let switched = false,
        id = 0;
      type Listener = (value: unknown) => void;
      const handlers = new Map<string, Set<Listener>>();
      const emit = (event: string, value: unknown) => {
        for (const handler of handlers.get(event) ?? []) handler(value);
      };
      const other = {
        on() {},
        removeListener() {},
        request: async ({ method }: { method: string }) => {
          ignored.push(method);
          throw Error("Wrong provider");
        },
      };
      const intended = {
        on(event: string, listener: Listener) {
          if (!handlers.has(event)) handlers.set(event, new Set());
          handlers.get(event)!.add(listener);
        },
        removeListener(event: string, listener: Listener) {
          handlers.get(event)?.delete(listener);
        },
        async request({ method, params }: { method: string; params?: unknown[] }) {
          selected.push(method);
          if (method === "eth_accounts" || method === "eth_requestAccounts") return [account];
          if (method === "eth_chainId") return switched ? "0x7a6a" : "0x1";
          if (method === "wallet_switchEthereumChain") {
            if ((params?.[0] as { chainId: string } | undefined)?.chainId !== "0x7a6a")
              throw Error("Local network only");
            switched = true;
            return null;
          }
          if (!switched || !["eth_signTypedData_v4", "eth_sendTransaction"].includes(method))
            throw Error("Unexpected wallet request");
          const sender = params?.[0];
          if (
            (typeof sender === "string" ? sender : (sender as { from: string }).from).toLowerCase() !==
            account.toLowerCase()
          )
            throw Error("Wrong account");
          const reply = await fetch(rpc, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
          });
          const data = await reply.json();
          if (data.error) throw Error(data.error.message);
          if (interruptSignature && method === "eth_signTypedData_v4") emit("accountsChanged", []);
          return data.result;
        },
      };
      Object.defineProperty(window, "ethereum", { value: other });
      Object.defineProperty(window, "pickerTrace", { value: { ignored, selected, emit } });
      const providers = [
        {
          info: {
            uuid: "c563ef0b-a123-44f1-bf68-f0ea1741858d",
            rdns: "test.default",
            name: "Default adapter",
            icon: "data:text/plain,unused",
          },
          provider: other,
        },
        {
          info: {
            uuid: "69388c32-5329-46be-921e-b903a873a297",
            rdns: "test.secondary",
            name: "Secondary adapter",
            get icon() {
              throw Error("Untrusted icon should never be read");
            },
          },
          provider: intended,
        },
      ];
      window.addEventListener("eip6963:requestProvider", () => {
        for (const detail of providers)
          window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail }));
      });
    },
    { account: owner, rpc, interruptSignature },
  );
  await page.goto("/");
  await page.locator("footer").waitFor();
  await button(page, "Connect wallet").click();
  await button(page, "Scan again").click();
  const provider = page.getByRole("button", { name: /Secondary adapter/ });
  await expect(provider).toHaveCount(1);
  const trace = () =>
    page.evaluate(() => {
      const { ignored, selected } = Reflect.get(window, "pickerTrace");
      return { ignored, selected } as { ignored: string[]; selected: string[] };
    });
  expect(await trace()).toEqual({ ignored: [], selected: [] });
  await provider.click();
  const account = button(page, short(getAddress(owner)));
  await expect(account).toBeVisible();
  return { d, local, owner, trace, account, provider };
}

test("EIP-6963 binds the chosen provider to signing, account details and disconnect", async ({
  page,
  context,
}) => {
  const { d, local, owner, account, trace, provider } = await announceProviders(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await account.click();
  const panel = page.locator(".account-view");
  await expect(panel).toContainText("Secondary adapter");
  await expect(panel).toContainText("test.secondary");
  await expect(panel).toContainText(getAddress(owner));
  await expect(panel.locator("[data-native-balance]")).toContainText("ETH");
  await panel.locator("[data-native-balance]").click();
  await expect(panel.locator("details")).toHaveAttribute("open", "");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await button(page, "Copy address").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(getAddress(owner));
  await button(page, "Close").click();
  await page.getByRole("navigation").getByRole("button", { name: "Vault" }).click();
  const balance = () =>
    local.readContract({ address: d.token, abi: tokenAbi, functionName: "balanceOf", args: [owner] });
  const before = await balance();
  await button(page, "Mint test tokens").click();
  await page.getByLabel("Amount in dUSD").fill("0.000001");
  await button(page, "Confirm mint").click();
  await expect(page.getByRole("dialog")).toContainText("Transaction confirmed");
  expect(await balance()).toBe(before + 1n);
  await button(page, "Close").click();
  expect((await trace()).selected).toEqual(
    expect.arrayContaining(["eth_requestAccounts", "wallet_switchEthereumChain", "eth_sendTransaction"]),
  );
  expect((await trace()).ignored).toEqual([]);
  await page.evaluate(() => Reflect.get(window, "pickerTrace").emit("chainChanged", "0x1"));
  await expect(page.getByRole("alert")).toContainText("Wallet network changed.");
  await button(page, "Reconnect").click();
  await provider.click();
  await account.click();
  await button(page, "Disconnect").click();
  await page.evaluate(() => Reflect.get(window, "pickerTrace").emit("accountsChanged", []));
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(button(page, "Connect wallet")).toBeVisible();
});

test("An account change after EIP-712 signing blocks activation through the old session", async ({
  page,
}) => {
  const { trace } = await announceProviders(page, true);
  await button(page, "New automation").click();
  await page.getByLabel("Recipient 1").fill(recipient());
  await page.getByLabel("Amount · dUSD").fill("2");
  await page.getByLabel("Total limit").fill("4");
  await button(page, "Review permission").click();
  await button(page, "Sign & activate").click();
  await expect(page.getByRole("dialog")).toContainText("Wallet account changed.");
  await expect(page.getByRole("dialog")).toContainText("Connect wallet");
  const { selected, ignored } = await trace();
  expect(selected).toContain("eth_signTypedData_v4");
  expect(selected).not.toContain("eth_sendTransaction");
  expect(ignored).toEqual([]);
});

// Run against the built read-only artifact. The browser only sees packaged files
// under a reserved origin. No listener, RPC, live wallet or database is needed.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { chromium, expect } from "@playwright/test";

const dist = resolve(process.argv[2] ?? "dist");
const origin = "https://relayloom.invalid";
const allowed = ["eth_accounts", "eth_chainId", "eth_getBalance", "eth_requestAccounts"];
const account = "0x1234567890123456789012345678901234567890";
const assets = await readdir(resolve(dist, "assets"));
const js = (
  await Promise.all(
    assets
      .filter((name) => name.endsWith(".js"))
      .map((name) => readFile(resolve(dist, "assets", name), "utf8")),
  )
).join("\n");
assert.deepEqual([...new Set(js.match(/(?:eth|wallet)_[A-Za-z0-9_]+/g))].sort(), allowed);
assert.doesNotMatch(js, /personal_sign|localhost|127\.0\.0\.1|deployment\.json|sessionStorage/);
const browser = await chromium.launch();
const button = (page, name) => page.getByRole("button", { name, exact: true });

async function session(width, provider) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const asset = path.startsWith("/assets/") && assets.includes(path.slice(8));
    if (url.origin !== origin || (!asset && !["/console", "/mark.svg"].includes(path))) {
      errors.push("Unexpected request: " + url);
      await route.abort();
      return;
    }
    await route.fulfill({
      path: resolve(dist, path === "/console" ? "index.html" : path.slice(1)),
      contentType:
        {
          ".js": "text/javascript",
          ".css": "text/css",
          ".woff2": "font/woff2",
          ".svg": "image/svg+xml",
        }[extname(path)] ?? "text/html",
    });
  });
  await page.addInitScript(
    ({ account, provider }) => {
      const trace = [];
      const events = new Map();
      const wallet = {
        on(event, handler) {
          events.set(event, handler);
        },
        removeListener(event) {
          events.delete(event);
        },
        async request({ method, params }) {
          trace.push({ method, params });
          if (method === "eth_accounts" || method === "eth_requestAccounts") return [account];
          if (method === "eth_chainId") return "0x89";
          if (method === "eth_getBalance") return "0x1158e460913d0001";
          throw Error("Unexpected request");
        },
      };
      Object.assign(window, { trace, emit: (event, value) => events.get(event)?.(value) });
      if (provider === "legacy") Object.defineProperty(window, "ethereum", { value: wallet });
      if (provider === "announced") {
        Object.defineProperty(window, "ethereum", {
          value: {
            ...wallet,
            request: async () => {
              trace.push({ method: "wrong-provider" });
              throw Error("Wrong provider");
            },
          },
        });
        window.addEventListener("eip6963:requestProvider", () =>
          window.dispatchEvent(
            new CustomEvent("eip6963:announceProvider", {
              detail: {
                provider: wallet,
                info: {
                  uuid: "c563ef0b-a123-44f1-bf68-f0ea1741858d",
                  name: "Test adapter",
                  rdns: "test.adapter",
                  get icon() {
                    throw Error("Do not load wallet images");
                  },
                },
              },
            }),
          ),
        );
      }
    },
    { account, provider },
  );
  await page.goto(origin + "/console#connect");
  await expect(page.getByRole("dialog")).toContainText("Connect wallet");
  await expect(page).toHaveURL(origin + "/console");
  assert.deepEqual(await page.evaluate(() => window.trace), []);
  assert.equal(await button(page, "Use local wallet").count(), 0);
  if (provider) {
    const choice = page.getByRole("button", {
      name: provider === "legacy" ? "Browser wallet" : /Test adapter/,
    });
    await choice.click();
    await expect(page.getByRole("dialog")).toContainText("Connected wallet");
    await expect(page.getByRole("dialog")).toContainText("Polygon · 137");
    await expect(page.getByRole("dialog")).toContainText(account);
    await expect(page.locator("[data-native-balance]")).toHaveText("1.250000000000000001 POL");
    await expect(page.getByRole("dialog")).not.toContainText("dUSD");
    await button(page, "Close").click();
  } else {
    await page.getByRole("button", { name: /Explore example vault/ }).click();
    await expect(button(page, "Connect wallet")).toBeVisible();
  }
  await expect(page.locator(".balance")).toContainText("Example vault");
  await expect(page.locator(".balance")).not.toContainText(account.slice(0, 6));
  const balance = await page.locator(".balance").innerText();
  const go = async (name) =>
    page.getByRole("navigation").getByRole("button", { name, exact: true }).click();
  for (const name of [
    "Overview",
    "Automations",
    "Vault",
    "Executions",
    "Infrastructure",
    "Developers",
  ]) {
    await go(name);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name);
    await expect(page.locator("main")).toContainText("Example vault");
  }
  await go("Overview");
  await page.locator("button.rule").first().click();
  await page.getByText("Preview revocation").click();
  await expect(page.getByRole("dialog")).toContainText("unchanged");
  await button(page, "Close").click();
  await button(page, "New automation").click();
  await page.getByLabel("Recipient 1").fill("0x0000000000000000000000000000000000001234");
  await page.getByLabel("Amount · dUSD").fill("4");
  await page.getByLabel("Total limit").fill("20");
  await button(page, "Review permission").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Permission preview");
  await expect(dialog.getByRole("heading", { name: "Permission preview" })).toBeFocused();
  assert.equal(await dialog.evaluate((element) => element.scrollTop), 0);
  await expect(dialog).toContainText("Up to 5 runs");
  await expect(dialog).not.toContainText("Sign & activate");
  await button(page, "Close preview").click();
  await go("Vault");
  for (const [action, preview] of [
    ["Deposit", "Preview deposit"],
    ["Withdraw", "Preview withdraw"],
    ["Mint test tokens", "Preview mint"],
  ]) {
    await button(page, action).click();
    await page.getByLabel("Amount in dUSD").fill("1");
    await button(page, preview).click();
    await expect(dialog).toContainText("Vault after");
    await button(page, "Close preview").click();
  }
  assert.equal(await page.locator(".balance").innerText(), balance);
  if (provider) {
    const trace = await page.evaluate(() => window.trace);
    assert.deepEqual([...new Set(trace.map((item) => item.method))].sort(), allowed);
    assert.deepEqual(trace.find((t) => t.method === "eth_getBalance").params, [account, "latest"]);
    assert.equal(trace.filter((t) => t.method === "eth_requestAccounts").length, 1);
    if (provider === "legacy") {
      await page.locator("button.wallet").click();
      await button(page, "Disconnect").click();
    } else {
      await page.evaluate(() => window.emit("chainChanged", "0x1"));
      await expect(page.getByRole("alert")).toContainText("Wallet network changed.");
      await button(page, "Reconnect").click();
      await page.getByRole("button", { name: /Test adapter/ }).click();
      await expect(page.getByRole("dialog")).toContainText("Connected wallet");
      await page.evaluate(() => window.emit("accountsChanged", []));
      await expect(page.getByRole("dialog")).toContainText("Wallet account changed.");
      await button(page, "Close").click();
    }
    await expect(button(page, "Connect wallet")).toBeVisible();
  }
  assert.deepEqual(errors, []);
  await page.close();
  console.log("Read-only console passed", width, provider ?? "no provider");
}

try {
  await session(1440, "announced");
  await session(390, "legacy");
  await session(320);
} finally {
  await browser.close();
}

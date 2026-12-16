import { expect, type Page, test } from "@playwright/test";
import type { Deployment } from "@relayloom/sdk";
import { toHex } from "viem";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

// Present the remote profile to the console, but route only read methods to
// the disposable local chain. Neither the fixture nor the wallet signs.
async function pilot(page: Page, sponsored?: boolean) {
  const local: Deployment = await (await page.request.get("/deployment.json")).json();
  expect(local.chainId).toBe(31338);
  expect(new URL(local.rpc).hostname).toBe("127.0.0.1");
  const d = { ...local, chainId: 84532, rpc: "https://rpc.relayloom.invalid/" };
  let reads = 0,
    checks = 0;
  await page.route("**/deployment.json", (route) => route.fulfill({ json: d }));
  await page.route(d.rpc, async (route) => {
    const body = route.request().postDataJSON();
    const batch = Array.isArray(body) ? body : [body];
    for (const { method } of batch)
      expect(["eth_chainId", "eth_getBlockByNumber", "eth_call"]).toContain(method);
    reads++;
    const response = await page.request.post(local.rpc, { data: body });
    const data = await response.json();
    for (const result of Array.isArray(data) ? data : [data]) {
      if (batch.find((r) => r.id === result.id)?.method === "eth_chainId")
        result.result = toHex(d.chainId);
    }
    await route.fulfill({ json: data });
  });
  await page.route("**/v1/status?owner=*", (route) => {
    expect(new URL(route.request().url()).searchParams.get("owner")?.toLowerCase()).toBe(
      d.owner.toLowerCase(),
    );
    checks++;
    return route.fulfill({
      json: {
        chainId: d.chainId,
        executor: d.executor,
        sponsored,
        workers: 1,
        jobs: [],
        queued: 0,
        pending: 0,
        retries: 0,
        dead: 0,
        providers: [],
      },
    });
  });
  await page.addInitScript(
    ({ owner, chain }) => {
      const actions: string[] = [];
      Object.defineProperty(window, "pilotActions", { value: actions });
      Object.defineProperty(window, "ethereum", {
        value: {
          on() {},
          removeListener() {},
          async request({ method }: { method: string }) {
            if (method === "eth_accounts" || method === "eth_requestAccounts") return [owner];
            if (method === "eth_chainId") return chain;
            actions.push(method);
            throw Error("No transactions in the pilot fixture");
          },
        },
      });
    },
    { owner: d.owner, chain: toHex(d.chainId) },
  );
  await page.goto("/");
  await expect(page.getByRole("main")).toContainText("Base Sepolia");
  await expect(page.getByRole("main")).toContainText("no monetary value");
  expect([reads, checks]).toEqual([0, 0]);
  await button(page, "Connect wallet").click();
  await expect(button(page, "Use local wallet")).toHaveCount(0);
  await button(page, "Browser wallet").click();
  await expect(page.locator("footer")).toContainText("Connected");
  return {
    allow: (allowed: boolean) => {
      sponsored = allowed;
    },
    requests: () => [reads, checks],
    actions: () => page.evaluate(() => Reflect.get(window, "pilotActions")),
  };
}

async function compose(page: Page) {
  await button(page, "New automation").click();
  await page.getByLabel("Recipient 1").fill("0x0000000000000000000000000000000000001234");
  await page.getByLabel("Amount · dUSD").fill("1");
  await page.getByLabel("Total limit").fill("10");
}

test("A missing or invalid deployment offers the mixer without an active console", async ({ page }) => {
  for (const status of [404, 200]) {
    await page.route(
      "**/deployment.json",
      (route) => route.fulfill({ status, contentType: "text/html", body: "<html>Fallback</html>" }),
      { times: 1 },
    );
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Console offline" })).toBeVisible();
    await expect(button(page, "Connect wallet")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Relayloom" })).toHaveAttribute("href", "/about.html");
  }
  await page.getByRole("link", { name: "Try the mixer" }).click();
  await expect(page).toHaveURL("/about.html#simulator");
  await expect(page.getByRole("slider", { name: "Spending cap" })).toBeVisible();
});

for (const eligible of [false, undefined]) {
  test(
    "Designated execution requires confirmed sponsorship · " +
      (eligible === false ? "unlisted" : "unknown"),
    async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const trace = await pilot(page, eligible);
      const reason = eligible === false ? "This wallet isn’t sponsored" : "Sponsorship unconfirmed";
      await expect(page.locator("main .support")).toContainText(reason);
      const dialog = page.getByRole("dialog");
      await page.locator("button.rule").first().click();
      await expect(dialog).toContainText("Only the designated executor can run this rule.");
      await button(page, "Close").click();
      await compose(page);
      await expect(dialog).toContainText(reason);
      await expect(page.getByLabel("Execution access").locator('option[value="worker"]')).toBeDisabled();
      await expect(button(page, "Review permission")).toBeDisabled();
      await page.getByLabel("Execution access").selectOption("any");
      await button(page, "Review permission").click();
      await expect(dialog).toContainText("Permissionless");
      await expect(dialog).toContainText("Arrange execution yourself.");
      await expect(button(page, "Sign & activate")).toBeEnabled();
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      expect(await trace.actions()).toEqual([]);
    },
  );
}

test("Loss of sponsorship during review prevents a designated signature", async ({ page }) => {
  const trace = await pilot(page, true);
  await compose(page);
  await button(page, "Review permission").click();
  await expect(page.getByRole("dialog")).toContainText("Eligible for execution gas");
  trace.allow(false);
  await button(page, "Sign & activate").click();
  await expect(page.getByRole("dialog")).toContainText("No new signature was requested.");
  await expect(button(page, "Sign & activate")).toBeDisabled();
  await expect(button(page, "Invalidate nonce")).toHaveCount(0);
  expect(await trace.actions()).toEqual([]);
});

test("Background tabs stop pilot reads and refresh on return", async ({ page }) => {
  await page.clock.install();
  const trace = await pilot(page, true);
  const hidden = (value: boolean) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
      document.dispatchEvent(new Event("visibilitychange"));
    }, value);
  await hidden(true);
  await page.evaluate(() => new Promise(requestAnimationFrame));
  const before = trace.requests();
  await page.clock.fastForward(120000);
  expect(trace.requests()).toEqual(before);
  await hidden(false);
  await expect.poll(() => trace.requests()[0]).toBeGreaterThan(before[0]);
  await expect.poll(() => trace.requests()[1]).toBeGreaterThan(before[1]);
});

import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const pages = ["Overview", "Automations", "Vault", "Executions", "Infrastructure", "Developers"];
const viewports = [
  [1440, 900],
  [1920, 1080],
  [1280, 800],
  [390, 844],
];
for (const [width, height] of viewports) {
  test("Dashboard, wallet and page layouts at " + width, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewportSize({ width, height });
    const start = Date.now();
    await page.goto("/");
    await expect(page.locator("footer")).toBeVisible();
    console.log("Navigation until first contract render (ms)", Date.now() - start);
    await page.getByRole("button", { name: "Connect wallet" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 2000 });
    await page.getByRole("button", { name: "Use local wallet" }).click();
    await expect(page.locator("footer")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const issues: string[] = [];
    for (const name of pages) {
      await page.getByRole("navigation").getByRole("button", { name, exact: true }).click();
      await expect(
        page.getByRole("navigation").getByRole("button", { name, exact: true }),
      ).toHaveAttribute("aria-current", "page");
      await expect(page.locator("footer")).toBeVisible();
      await page.mouse.move(0, 0);
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect.soft(extra, name + " horizontal overflow").toBeLessThanOrEqual(0);
      if (process.env.CAPTURE === "1" && (name === "Overview" || width === 1440 || width === 390))
        await page.screenshot({
          path: "portfolio-assets/" + name.toLowerCase() + "-" + width + ".png",
          animations: "disabled",
        });
      if (width === 1440 || width === 390) {
        const axe = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();
        for (const v of axe.violations)
          issues.push([name, v.id, v.nodes[0].html, v.nodes[0].failureSummary].join(" "));
      }
    }
    await page.getByRole("button", { name: "New automation", exact: true }).click();
    const modal = page.getByRole("dialog");
    await expect(modal).toBeVisible();
    expect(await modal.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
    const dialogAudit = await new AxeBuilder({ page })
      .include("dialog")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    for (const v of dialogAudit.violations)
      issues.push([v.id, v.nodes[0].html, v.nodes[0].failureSummary].join(" "));
    await page.keyboard.press("Escape");
    await expect(modal).toHaveCount(0);
    expect(issues).toEqual([]);
    expect(errors).toEqual([]);
  });
}
test("RPC failure is visible and retry restores the application", async ({ page }) => {
  const endpoint = "**:" + (process.env.VITE_ANVIL_PORT ?? "8546") + "/**";
  await page.route(endpoint, (route) => route.abort());
  await page.goto("/");
  await expect(page.getByRole("alert").first()).toBeVisible();
  await page.unroute(endpoint);
  await page.getByRole("button", { name: "Retry" }).first().click();
  await expect(page.locator("footer")).toBeVisible();
});

test("Workspace commands inspect rules, navigate and filter indexed attempts", async ({ page }) => {
  await page.goto("/");
  await page.locator("footer").waitFor();
  const next = page.getByRole("button", { name: /Next slot · UTC sorted/ });
  await next.click();
  await expect(next).toHaveAccessibleName(/descending/);
  await page.keyboard.press("Control+k");
  const search = page.getByRole("dialog").getByRole("searchbox");
  await expect(search).toBeFocused();
  await search.fill("Recurring payment");
  await search.press("Enter");
  await expect(page.getByRole("dialog")).toContainText("Permission details");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Search workspace" }).click();
  await search.fill("Executions");
  await search.press("Enter");
  await expect(page.getByRole("heading", { name: "Executions", exact: true })).toBeVisible();
  await page.getByRole("searchbox").fill("no matching hash");
  await expect(page.getByText("No matching jobs.")).toBeVisible();
  await page.getByRole("searchbox").clear();
  await page.getByLabel("Filter states").selectOption("finalized");
  await expect(page.locator("button.job").first()).toContainText("finalized");
});

test("The rule bank switches permissions and opens the selected rule in read-only mode", async ({
  page,
}) => {
  await page.goto("/");
  const keys = page.locator("button.channel");
  await expect(keys.first()).toHaveAttribute("aria-pressed", "true");
  await keys.nth(1).click();
  await expect(keys.first()).toHaveAttribute("aria-pressed", "false");
  await expect(keys.nth(1)).toHaveAttribute("aria-pressed", "true");
  const display = page.locator("button.monitor");
  await expect(display).toContainText("CH 02");
  const id = (await keys.nth(1).getAttribute("title"))!.split(" · ").at(-1)!;
  await display.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Permission details");
  await expect(dialog).toContainText(id);
  await page.keyboard.press("Escape");
  await expect(display).toBeFocused();
  // Recovery tests leave revoked rules in front of the active schedules on repeat runs.
  const scheduled = page.locator("button.channel.active, button.channel.waiting");
  const next = page.getByRole("button", { name: "Next rule bank" });
  while (!(await scheduled.count()) && (await next.isVisible()) && (await next.isEnabled())) {
    await next.click();
  }
  await scheduled.first().click();
  await expect(page.locator(".monitor-time b")).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
  await expect(page.locator(".monitor-time small")).toHaveText(/^\d{2} [A-Za-z]+ \d{4}$/);
  await expect(page.getByRole("button", { name: "Connect wallet" })).toBeVisible();
});

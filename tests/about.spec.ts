import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

for (const [width, height] of [
  [1440, 900],
  [390, 844],
]) {
  test("Relayloom introduction, motion and console link at " + width, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/about.html");
    await expect(page).toHaveTitle("Relayloom");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Recurring token payments.");
    const motion = page.getByRole("button", { name: "Play sequence" });
    await expect(motion).toBeVisible();
    const selected = page.getByRole("button", { name: "Inspect week 3" });
    await expect(selected).toHaveAttribute("aria-pressed", "true");
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const levels = await page
      .locator(".bank-bars .vu")
      .evaluateAll((bars) => bars.map((bar) => bar.getBoundingClientRect().height));
    expect(levels).toHaveLength(8);
    expect(Math.min(...levels)).toBeGreaterThan(45);
    if (process.env.CAPTURE === "1") {
      await page.screenshot({ path: "portfolio-assets/about-" + width + ".png" });
      for (const [section, image] of [
        ["#simulator", "mixer"],
        ["#faq", "manual"],
      ]) {
        await page.locator(section).evaluate((el) => el.scrollIntoView({ block: "center" }));
        await page.screenshot({ path: `portfolio-assets/${image}-${width}.png` });
      }
      await page.evaluate(() => window.scrollTo(0, 0));
    }
    await motion.click();
    await expect(selected).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByRole("button", { name: "Inspect week 4" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByRole("button", { name: "Pause sequence" }).click();
    await expect(motion).toBeVisible();
    await page.getByText("Who controls my vault?").click();
    await expect(page.getByText(/Only you can withdraw/)).toBeVisible();
    const report = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(report.violations.map((v) => [v.id, v.nodes[0].html, v.nodes[0].failureSummary])).toEqual([]);
    expect(errors).toEqual([]);
    await page.getByRole("main").getByRole("link", { name: "Launch console" }).click();
    await expect(page).toHaveURL("/");
    await expect(page).toHaveTitle("Overview · Relayloom");
  });
}
test("Rule simulator applies pre-payment threshold, spending cap, balance and time limit", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/about.html");
  await page.getByRole("link", { name: "Try a schedule" }).click();
  const preview = page.locator("#simulator [aria-live=polite]");
  await expect(preview).toContainText("6 of 8 payments");
  await expect(preview).toContainText("exceed the spending cap");
  const minimum = page.getByRole("slider", { name: "Minimum before payment" });
  await minimum.press("End");
  await expect(preview).toContainText("0 of 8 payments");
  await expect(preview).toContainText("below the pre-payment minimum");
  // Exactly 2,000 qualifies for one payment. The minimum applies before the transfer.
  for (let i = 0; i < 5; i++) await minimum.press("ArrowLeft");
  await expect(preview).toContainText("1 of 8 payments");
  await expect(preview).toContainText("1,750 dUSD");
  await minimum.press("Home");
  await page.getByRole("slider", { name: "Spending cap" }).press("End");
  await expect(preview).toContainText("8 of 8 payments");
  await expect(preview).toContainText("eight-week window ends");
  await page.getByRole("slider", { name: "Weekly payment" }).press("End");
  await expect(preview).toContainText("4 of 8 payments");
  await expect(preview).toContainText("can’t cover");
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(preview).toContainText("6 of 8 payments");
});

test("Week keys and amount dial share the payment simulator's limits", async ({ page }) => {
  await page.goto("/about.html");
  await page.getByRole("button", { name: "Inspect week 5" }).click();
  await expect(page.getByRole("button", { name: "Play sequence" })).toBeVisible();
  const status = page.locator(".glass [aria-live=polite]");
  await expect(status).toHaveText("Week 5. 250 dUSD paid. Balance 750 dUSD.");
  const dial = page.getByRole("slider", { name: "Amount dial" });
  const bounds = await dial.boundingBox();
  if (!bounds) throw Error("The amount dial is missing");
  const x = bounds.x + bounds.width / 2,
    y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 24, { steps: 6 });
  await page.mouse.up();
  const amount = page.getByRole("slider", { name: "Weekly payment" });
  await expect(amount).toHaveValue("300");
  await expect(status).toHaveText("Week 5. 300 dUSD paid. Balance 500 dUSD.");
  await dial.press("ArrowRight");
  await expect(amount).toHaveValue("325");
  await expect(status).toHaveText("Week 5. No payment. Balance 700 dUSD.");
  await expect(page.locator(".estimate")).toContainText("4 of 8 payments");
  await amount.press("Home");
  await expect(dial).toHaveValue("25");
  await expect(status).toHaveText("Week 5. 25 dUSD paid. Balance 1,875 dUSD.");
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(dial).toHaveValue("250");
  await expect(status).toHaveText("Week 5. 250 dUSD paid. Balance 750 dUSD.");
});

test("Mixer selects a week on both devices and exports the eight closing balances", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/about.html#simulator");
  await page.getByRole("button", { name: /^W7,/ }).click();
  await expect(page.getByRole("button", { name: "Inspect week 7" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator(".scrub")).toContainText("On hold");
  await page.getByRole("slider", { name: "Spending cap" }).press("End");
  await expect(page.locator(".scrub")).toContainText("250 paid");
  await expect(page.locator(".scrub")).toContainText("Bal 250");
  const file = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export CSV" }).click();
  const csv = await file;
  expect(csv.suggestedFilename()).toBe("relayloom-schedule.csv");
  const content = await (await csv.createReadStream()).toArray();
  const lines = Buffer.concat(content).toString().trim().split(/\r?\n/);
  expect(lines).toHaveLength(9);
  expect(lines[7]).toBe("7,500,250,250");
  expect(lines[8]).toBe("8,250,250,0");
  await page.getByRole("button", { name: "Play preview" }).click();
  await expect(page.getByRole("button", { name: /^W8,/ })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Pause preview" }).click();
});
test("The illustrated manual turns in both directions and links to the console", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/about.html#faq");
  const current = page.locator(".chapters [aria-pressed=true]");
  await expect(page.locator("#page svg.manual-diagram")).toBeVisible();
  await page.getByRole("button", { name: "Previous page" }).click();
  await expect(current).toContainText("Can I change");
  await page.getByRole("button", { name: "Which wallets can I connect?" }).click();
  await expect(page.locator("#page")).toContainText("wallet detected in your browser");
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.locator("#page")).toContainText("Only you can withdraw");
  await page.getByRole("link", { name: "Open console" }).click();
  await expect(page).toHaveURL("/");
});

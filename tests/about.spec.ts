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
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Recurring token payments.");
    const motion = page.getByRole("button", { name: "Play sequence" });
    await expect(motion).toBeVisible();
    const selected = page.getByRole("button", { name: "Inspect week 3" });
    await expect(selected).toHaveAttribute("aria-pressed", "true");
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    if (process.env.CAPTURE === "1")
      await page.screenshot({ path: "portfolio-assets/about-" + width + ".png" });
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

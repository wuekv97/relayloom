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
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Recurring token payments");
    const motion = page.getByRole("button", { name: "Play animation" });
    await expect(motion).toBeVisible();
    await expect(page.locator("canvas")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator(".filaments")).toHaveCSS("animation-play-state", "paused");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    if (process.env.CAPTURE === "1")
      await page.screenshot({ path: "portfolio-assets/about-" + width + ".png" });
    await motion.click();
    await expect(page.locator(".filaments")).toHaveCSS("animation-play-state", "running");
    await page.getByRole("button", { name: "Pause animation" }).click();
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
  const preview = page.locator("[aria-live=polite]");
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

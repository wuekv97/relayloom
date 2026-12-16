import { chromium } from "@playwright/test";

// Use a clean browser context per viewport and the launcher's disposable chain.
const port = Number(process.env.RELAYLOOM_UI_PORT ?? 5174);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error("Invalid local UI port");
const url = `http://127.0.0.1:${port}`;
const browser = await chromium.launch();
try {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    const page = await browser.newPage({ viewport, locale: "en-US", timezoneId: "UTC" });
    const deployment = await page.request.get(`${url}/deployment.json`);
    if ((await deployment.json()).chainId !== 31338) throw Error("Local demonstration only");
    const dialog = page.getByRole("dialog");
    const capture = async (name) => {
      await page.mouse.move(0, 0);
      await page.evaluate(() => document.fonts.ready);
      if (await dialog.evaluate((el) => el.scrollWidth > el.clientWidth + 1))
        throw Error(`${name} overflows at ${viewport.width}px`);
      await page.screenshot({
        path: `portfolio-assets/${name}-${viewport.width}.png`,
        animations: "disabled",
      });
    };
    await page.goto(url);
    await page.locator("footer").filter({ hasText: "Read only" }).waitFor();
    await page.getByRole("button", { name: "Connect wallet" }).click();
    const local = dialog.locator(".provider-picker").getByRole("button", { name: "Use local wallet" });
    await local.waitFor();
    await capture("wallet-choice");
    await local.click();
    await dialog.waitFor({ state: "hidden" });
    await page.locator("button.wallet .fingerprint").waitFor();
    await page.locator("button.wallet").click();
    await dialog.locator(".account-view [data-native-balance]").waitFor();
    await capture("connected-wallet");
    await page.close();
  }
} finally {
  await browser.close();
}

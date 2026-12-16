import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "@playwright/test";

const url = "http://127.0.0.1:5174";
const browser = await chromium.launch();
const size = { width: 1440, height: 900 };
const context = await browser.newContext({
  viewport: size,
  timezoneId: "UTC",
  locale: "en-US",
  recordVideo: { dir: ".local/recording", size },
});
const page = await context.newPage();
const video = page.video();
const button = (name) => page.getByRole("button", { name, exact: true }).first();
const click = async (name, pause = 2000) => {
  const item = button(name);
  await item.hover();
  await wait(380);
  await item.click();
  await wait(pause);
};
const type = async (item, value) => {
  await item.fill("");
  await item.pressSequentially(value, { delay: 90 });
  await wait(1000);
};
const confirmed = async () => {
  await page.getByText("Transaction confirmed", { exact: true }).waitFor({ timeout: 15000 });
  await wait(2300);
  await click("Close");
};
let ready = false;
try {
  await page.goto(url);
  await page.locator("footer").waitFor();
  const deployment = await page.request.get(url + "/deployment.json");
  if ((await deployment.json()).chainId !== 31338) throw Error("Local demonstration only");
  const start = Date.now();
  await wait(4000);
  await click("Connect wallet");
  await click("Use demo wallet", 2700);
  await click("Vault");
  await click("Deposit", 1000);
  await type(page.getByLabel("Amount in dUSD"), "500");
  await click("Confirm deposit", 250);
  await confirmed();
  await click("Overview", 1200);
  await click("New automation", 2000);
  await page.getByLabel("Recipient 1").fill("0x0000000000000000000000000000000000001234");
  await wait(1000);
  await type(page.getByLabel("Amount · dUSD"), "125");
  await type(page.getByLabel("Interval · seconds"), "3600");
  await type(page.getByLabel("Total limit"), "750");
  await type(page.getByLabel("Start delay"), "12");
  await click("Review permission", 4200);
  const id = (await page.getByText(/^ID · 0x/).innerText()).match(/0x[0-9a-f]{64}/)[0];
  const short = id.slice(0, 6) + "…" + id.slice(-4);
  await click("Sign & activate", 250);
  await confirmed();
  await click("Executions", 1700);
  const settled = page
    .locator(".job")
    .filter({ hasText: short })
    .filter({ hasText: "finalized" })
    .first();
  await settled.waitFor({ timeout: 25000 });
  await wait(1500);
  await settled.click();
  await wait(4500);
  await click("Close", 1100);
  await click("Automations", 1700);
  const rule = page.locator(".rule").filter({ hasText: short });
  await rule.click();
  await wait(2700);
  await click("Revoke permanently", 250);
  await confirmed();
  await rule.getByText("Revoked").waitFor();
  await wait(2800);

  await wait(Math.max(3200, 68000 - (Date.now() - start)));
  ready = true;
} finally {
  await context.close();
  await browser.close();
  if (ready) {
    mkdirSync("portfolio-assets", { recursive: true });
    execFileSync("ffmpeg", [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-i",
      await video.path(),
      "-c:v",
      "libx264",
      "-preset",
      "fast",
      "-crf",
      "19",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      "portfolio-assets/demo.mp4",
    ]);
  }
}

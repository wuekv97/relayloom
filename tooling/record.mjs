import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "@playwright/test";

const port = Number(process.env.RELAYLOOM_UI_PORT ?? 5174);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error("Invalid local UI port");
const url = `http://127.0.0.1:${port}`;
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
  const notice = page.getByText("Transaction confirmed", { exact: true });
  await notice.waitFor({ timeout: 15000 });
  await notice.scrollIntoViewIfNeeded();
  await wait(2300);
  await click("Close");
};
let ready = false;
try {
  const deployment = await page.request.get(`${url}/deployment.json`);
  if ((await deployment.json()).chainId !== 31338) throw Error("Local demonstration only");
  const start = Date.now();
  await page.goto(`${url}/about.html`);
  const simulator = page.getByRole("link", { name: "Try a schedule" });
  await simulator.waitFor();
  await page.evaluate(() => document.fonts.ready);
  await wait(1900);
  await click("Inspect week 5", 850);
  const amount = page.getByRole("slider", { name: "Amount dial" });
  await amount.hover();
  await amount.press("ArrowUp");
  await wait(450);
  await amount.press("ArrowUp");
  await wait(900);
  await simulator.hover();
  await wait(300);
  await simulator.click();
  await wait(1000);
  const cap = page.getByRole("slider", { name: "Spending cap" });
  await cap.hover();
  for (let i = 0; i < 3; i++) {
    await cap.press("ArrowRight");
    await wait(250);
  }
  await wait(850);
  await page
    .locator("footer")
    .evaluate((footer) => footer.scrollIntoView({ behavior: "smooth", block: "end" }));
  await wait(1000);
  await click("Who controls my vault?", 1700);
  const launch = page.getByRole("contentinfo").getByRole("link", { name: "Open console" });
  await launch.hover();
  await wait(450);
  await launch.click();
  await page.waitForURL(`${url}/`);
  await page.locator("footer").filter({ hasText: "Read only" }).waitFor();
  await wait(1700);
  for (const index of [1, 0]) {
    const channel = page.locator("button.channel").nth(index);
    await channel.hover();
    await wait(300);
    await channel.click();
    await wait(1300);
  }
  await click("Connect wallet");
  await click("Use local wallet", 2700);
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
  await click("Hourly", 1100);
  await type(page.getByLabel("Total limit"), "750");
  await type(page.getByLabel("Start delay"), "15");
  await click("Review permission", 4200);
  const id = (await page.getByText(/^ID · 0x/).innerText()).match(/0x[0-9a-f]{64}/)[0];
  const short = `${id.slice(0, 6)}…${id.slice(-4)}`;
  await click("Sign & activate", 250);
  await confirmed();
  await click("Executions", 1700);
  await type(page.getByRole("searchbox"), id.slice(0, 10));
  const settled = page
    .locator(".job")
    .filter({ hasText: short })
    .filter({ hasText: "finalized" })
    .first();
  await settled.waitFor({ timeout: 25000 });
  await wait(1500);
  await settled.click();
  await wait(2350);
  await page.getByRole("dialog").locator(".step").last().scrollIntoViewIfNeeded();
  await wait(2500);
  await click("Close", 1100);
  await click("Automations", 1700);
  await type(page.getByRole("searchbox"), id.slice(0, 10));
  const rule = page.locator(".rule").filter({ hasText: short });
  await rule.click();
  await wait(2700);
  await click("Revoke permanently", 250);
  await confirmed();
  await rule.getByText("Revoked").waitFor();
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
      // Discard the initial paint and the empty frames between the two documents.
      // Every rendered page has at least 1% dark pixels from the ink and displays.
      "-vf",
      [
        "trim=start=0.60",
        "blackframe=amount=0:threshold=180",
        "metadata=select:key=lavfi.blackframe.pblack:value=0.5:function=greater",
        "setpts=N/(FRAME_RATE*TB)",
      ].join(","),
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

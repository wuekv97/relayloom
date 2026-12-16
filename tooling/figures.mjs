import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const plan = {
  name: "Relayloom",
  bg: "#101114",
  ink: "#f6f6f7",
  accent: "#ff8859",
  panel: "#1a1b20",
  line: "#44474e",
  radius: 6,
  cover:
    '<main><section>BRAND<small style="color:#ff9263">HALCYON LABS &nbsp; / &nbsp; LOCAL ANVIL</small></section><h1 style="font-size:65px;margin:28px 0">Signed transaction automation</h1><div style="position:absolute;top:263px;left:0;bottom:0;right:0;background:#f6804c"></div>SCREEN<div style="position:absolute;left:1220px;top:337px;color:#221712"><small>01 &nbsp; / &nbsp; AUTHORIZE</small><p style="margin:10px 0 80px;font-size:32px">EIP-712 rules</p><small>02 &nbsp; / &nbsp; EXECUTE</small><p style="margin:10px 0 80px;font-size:32px">Leased jobs</p><small>03 &nbsp; / &nbsp; RECONCILE</small><p style="margin:10px 0;font-size:32px">On-chain receipts</p></div></main><style>img{width:1080px;left:80px;top:293px;border-radius:7px}</style>',
  diagrams: [
    [
      "architecture",
      "From a signed rule to a receipt",
      [
        ["Wallet + SDK", "Review a scoped permission, sign its typed data and activate it."],
        ["Loom", "Verify the owner and nonce. Store the rule and emit Activated."],
        ["Indexer", "Read canonical logs through RPC. Persist the checkpoint with jobs."],
        ["PostgreSQL", "Lease a due slot. Persist the signed intent before broadcast."],
        ["Executor", "Simulate before signing. Send the saved bytes and monitor inclusion."],
        ["Reconciliation", "Match Executed and track depth. Replay if a checkpoint changes."],
      ],
      "The operator controls availability. The vault enforces the spending boundary.",
    ],
    [
      "contracts",
      "What a permission can spend",
      [
        ["Vault", "Only the owner funds the credited balance or withdraws to their wallet."],
        ["EIP-712 digest", "Bind recipients, amounts, caps and time to one chain and contract."],
        ["Activation", "Check EOA or ERC-1271 signature. Consume the owner nonce once."],
        ["Execution checks", "Require the expected due slot, executor, balance and active window."],
        ["Accounting", "Debit the full batch and advance the slot or retire the grant."],
        ["ERC-20 transfer", "Send only the signed amounts. Revert the whole batch on failure."],
      ],
      "An owner can revoke a grant before execution. Earlier settlement cannot be reversed.",
    ],
  ],
  font: "node_modules/@fontsource-variable/ibm-plex-sans/files/ibm-plex-sans-latin-wght-normal.woff2",
};
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1.25 });
const file = (name) =>
  "data:" +
  (name.endsWith("png") ? "image/png" : "font/woff2") +
  ";base64," +
  readFileSync(name).toString("base64");
const base = file("portfolio-assets/overview-1440.png");
const logo = readFileSync("public/mark.svg", "utf8");
const screen = '<img alt="Local demonstration" src="' + base + '">';
const style =
  '<style>@font-face{font-family:brand;src:url("' +
  file(plan.font) +
  '")}*{box-sizing:border-box}body{margin:0;color:' +
  plan.ink +
  ";background:" +
  plan.bg +
  ";font:24px/1.35 brand,sans-serif;overflow:hidden}header{font-weight:650;font-size:46px;letter-spacing:-2px;display:flex;gap:14px;align-items:center}header svg{width:62px}h1{font-size:70px;font-weight:550;letter-spacing:-3px;line-height:1.04;margin:32px 0}main{padding:80px}small,b{font:20px/1.5 monospace;letter-spacing:1px}b{color:" +
  plan.accent +
  "}img{position:absolute;box-shadow:0 40px 90px #0003}footer{position:absolute;bottom:64px;left:80px;right:80px;border-top:1px solid " +
  plan.line +
  ";padding-top:22px;display:flex;justify-content:space-between}article{width:410px;position:absolute;padding:26px 28px;border:1px solid " +
  plan.line +
  ";border-radius:" +
  plan.radius +
  "px;height:228px;background:" +
  plan.panel +
  "}h2{font-size:32px;margin:12px 0;font-weight:560;letter-spacing:-.8px}article p{font-size:21px;margin:0;line-height:1.37}section{display:flex;align-items:center;justify-content:space-between}.arrows{position:absolute;inset:0}</style>";
const brand = "<header>" + logo + plan.name + "</header>";
async function render(name, content) {
  await page.setContent(
    '<!DOCTYPE html><html lang="en"><meta charset="utf-8">' +
      style +
      "<body>" +
      content +
      "</body></html>",
  );
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((img) => img.decode()));
  });
  await page.screenshot({ path: "portfolio-assets/" + name + ".png" });
}
await render("cover", plan.cover.replace("BRAND", brand).replace("SCREEN", screen));
for (const [name, heading, parts, caption] of plan.diagrams) {
  const boxes = parts
    .map(
      ([title, text], i) =>
        '<article style="left:' +
        (80 + (i < 3 ? i : 5 - i) * 515) +
        "px;top:" +
        (i < 3 ? 286 : 610) +
        'px"><b>0' +
        (i + 1) +
        "</b><h2>" +
        title +
        "</h2><p>" +
        text +
        "</p></article>",
    )
    .join("");
  const paths = [
    "M501 400h80m-12 -12 12 12 -12 12",
    "M1016 400h80m-12 -12 12 12 -12 12",
    "M1315 526v70m-12 -12 12 12 12 -12",
    "M1096 724h-80m12 -12 -12 12 12 12",
    "M581 724h-80m12 -12 -12 12 12 12",
  ];
  const arrows =
    '<svg class="arrows" viewBox="0 0 1600 1000" stroke="' +
    plan.accent +
    '" fill="none" stroke-width="3">' +
    paths.map((d) => '<path d="' + d + '"/>').join("") +
    "</svg>";
  await render(
    name,
    "<main><section>" +
      brand +
      "<small>HALCYON LABS &nbsp; / &nbsp; " +
      name.toUpperCase() +
      "</small></section><h1>" +
      heading +
      "</h1>" +
      arrows +
      boxes +
      "<footer><small>" +
      caption +
      "</small><small>" +
      plan.name +
      "</small></footer></main>",
  );
}
await browser.close();

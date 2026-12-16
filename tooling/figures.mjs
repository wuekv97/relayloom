import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

// Render the actual console capture and two technical plates without network requests.
const output = process.argv[2] ?? "portfolio-assets";
const data = (file, type = "font/woff2") =>
  `data:${type};base64,${readFileSync(file).toString("base64")}`;
const geist = data("node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2");
const plex = data("node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2");
const mark = data("public/mark.svg", "image/svg+xml");
const weave = data("public/weave.webp", "image/webp");
const screen = data("portfolio-assets/overview-1440.png", "image/png");
const brand = `<div class="brand"><img alt="" src="${mark}">Relayloom</div>`;
const style = `
@font-face{font-family:Geist;src:url("${geist}");font-weight:100 900}
@font-face{font-family:Plex;src:url("${plex}")}
:root{--ink:#f7f6fb;--gray:#b6b5c4;--violet:#c6aefe;--mint:#6be3bd;--line:#36353f;--canvas:#090a0f}
*{box-sizing:border-box}
body,h1,h2,p{margin:0}
body{background:var(--canvas);color:var(--ink);font:24px/1.35 Geist,sans-serif}
main{width:1600px;height:1000px;position:relative;overflow:hidden;isolation:isolate;padding:58px 76px 54px}
.brand{font-size:41px;letter-spacing:-.055em;font-weight:600;display:flex;align-items:center;gap:.3em;line-height:1.04}
.brand img{width:1em;height:1em}
h1,h2{font-weight:530;line-height:1.06;letter-spacing:-.05em}
h1{font-size:65px;margin:39px 0 39px}
h1 span{color:var(--violet)}
p{color:var(--gray);letter-spacing:-.015em;line-height:1.36}
.mono{font:18px/1.3 Plex,monospace;text-transform:uppercase;letter-spacing:.058em}
.weave{position:absolute;inset:0 0 auto auto;width:1060px;
 mask-image:linear-gradient(90deg,transparent 4%,#000 85%),linear-gradient(180deg,#000 43%,transparent 100%);
 mask-composite:intersect;z-index:-1}
header,footer{display:flex;align-items:center;gap:32px}
header .mono{color:var(--violet);border-left:1px solid #474550;padding:0 30px}
footer{position:absolute;bottom:51px;left:76px;right:76px;border-top:1px solid var(--line);padding-top:25px;
 justify-content:space-between;font-size:21px;color:#c5c6cf;letter-spacing:-.01em}
footer .mono{color:#aaa4b9;font-size:17px}
footer b{font-weight:570;color:var(--mint)}
.cover{padding:65px 84px;background:#0b0b11}
.cover .weave{width:149%;top:-167px;right:-419px;transform:scaleY(-1);mask-image:linear-gradient(transparent,#000 42%)}
.cover .brand{font-size:98px;gap:.22em;letter-spacing:-.065em;font-weight:570}
.cover h1{font-size:32px;font-weight:410;letter-spacing:-.03em;color:#d4ccea;margin:20px 0 0 6px}
.screen{position:absolute;width:1104px;left:248px;top:256px;
  box-shadow:0 0 0 1px #cac3ff44,0 0 0 8px #2c293a,0 0 0 9px #544c70,0 16px 70px #08080b90;border-radius:12px}
.cover .field{position:absolute;inset:240px 0 0;z-index:-2;
  background:radial-gradient(circle,#6739ca44,transparent 70%),radial-gradient(#9b8cb044 1px,transparent 1.5px) 0 0/19px 19px;
  mask-image:linear-gradient(0deg,#000 55%,transparent)}
.rail{display:flex;gap:33px;align-items:center;position:absolute;top:265px;height:675px;
  color:#c6bbdf;writing-mode:vertical-rl}
.rail:before,.rail:after{content:"";flex:1;background:repeating-linear-gradient(0deg,#a49ac888 0 1px,transparent 1px 9px);
  width:12px}
.rail.left{left:100px;transform:rotate(180deg)}
.rail.right{right:100px}
.sequence{display:grid;grid-template-columns:310px 1fr;height:590px}
.sequence aside{padding-right:20px}
.sequence .mono{font-size:17px;color:var(--violet);line-height:1.1;margin-bottom:12px}
.sequence aside h2{color:#f3f1fa;font-size:29px;letter-spacing:-.028em;line-height:1.3}
.sequence aside p{font-size:20px;margin-top:8px;max-width:271px}
.sequence aside article{padding-top:16px;border-top:1px solid var(--line)}
.sequence aside article:first-child{margin-top:62px;height:177px}
.sequence aside article:nth-child(2){height:237px}
.sequence svg{width:100%;display:block}
.sequence text{text-anchor:middle;fill:var(--ink);font:21px Geist,sans-serif;letter-spacing:-.01em}
.sequence text.lane{font-weight:540;font-size:24px;letter-spacing:-.02em}
.sequence text.done{fill:var(--mint)}
.structure{position:relative;display:grid;grid-template-columns:429px 510px 1fr;gap:87px;height:585px}
.structure svg{position:absolute;inset:0;pointer-events:none}
.schema{border-radius:14px;border:1px solid #4e456b;background:linear-gradient(140deg,#1d1b2a,#111016);padding:26px 30px}
.schema .mono{color:var(--violet);font-size:17px}
.schema pre{margin:26px 0 22px;font:21px/1.39 Plex,monospace;letter-spacing:-.028em}
.schema pre em{color:#bfa5ff;font-style:normal}
.schema p{padding-top:16px;border-top:1px solid #3b374d;font-size:19px}
.checks,.controls{display:flex;justify-content:space-between;flex-direction:column}
.checks article,.controls article{border-top:1px solid #524a69;height:183px;padding-top:22px}
.structure h2{font-size:30px;letter-spacing:-.036em;font-weight:530;margin:0 0 15px}
.structure h2 span{color:var(--violet);font:19px/1.35 Plex,monospace;letter-spacing:0;padding-right:19px}
.checks p,.controls p{font-size:22px}
.controls{padding:0 0 0 8px}
.controls article{border-top-color:#343638}
.controls h2{color:var(--mint)}
`;
const cover = `
<main class="cover">
  <img class="weave" src="${weave}" alt="">
  ${brand}
  <h1>Signed payment automation</h1>
  <div class="field"></div>
  <img class="screen" src="${screen}" alt="Relayloom console">
  <div class="rail mono left">Halcyon Labs</div><div class="rail mono right">Anvil &nbsp;/&nbsp; Test dUSD</div>
</main>`;

function plate(index, label, title, diagram, note) {
  return `<main>
    <img class="weave" src="${weave}" alt="">
    <header>${brand}<span class="mono">${label}</span></header>
    <h1>${title}</h1>
    ${diagram}
    <footer><span>${note}</span><span class="mono">Halcyon Labs &ensp; / &ensp; ${index}</span></footer>
  </main>`;
}

// Lifelines represent participants. A row is a directed message, ordered top to bottom.
const participants = ["Owner wallet", "Loom vault", "Engine", "PostgreSQL"];
const messages = [
  [0, 1, "Signed permission"],
  [1, 2, "Activated log"],
  [2, 3, "Checkpoint + job"],
  [3, 2, "Due job lease"],
  [2, 1, "Simulate execution"],
  [2, 3, "Store signed intent"],
  [2, 1, "Submit execution"],
  [1, 2, "Executed log"],
  [2, 3, "Record confirmation"],
];
const x = (participant) => 126 + 295 * participant;
const lifelines = participants
  .map(
    (label, i) => `<g transform="translate(${x(i)} 0)">
  <rect x="-115" y="0" width="230" height="58" rx="8" fill="#1a1922" stroke="#484452"/>
  <text class="lane" y="37">${label}</text>
  <path d="M0 58V590" stroke="#666174" stroke-width="1.5" stroke-dasharray="4 6"/>
</g>`,
  )
  .join("");
const transfers = messages
  .map(([from, to, label], i) => {
    const y = 111 + i * 59;
    const direction = from < to ? 1 : -1;
    const color = i > 6 ? "#6be3bd" : "#b69bf9";
    return `<g transform="translate(0 ${y})">
    <text class="${i > 6 ? "done" : ""}" x="${(x(from) + x(to)) / 2}" y="-13">${label}</text>
    <circle cx="${x(from)}" r="5" fill="${color}"/>
    <path d="M${x(from)} 0 H${x(to) - direction * 4}m${-10 * direction} -7 ${10 * direction} 7 ${-10 * direction} 7" fill="none" stroke="${color}" stroke-width="2.25"/>
  </g>`;
  })
  .join("");
const architecture = plate(
  "01",
  "System architecture",
  "From signature to <span>settlement</span>",
  `<section class="sequence">
    <aside>
      <article><div class="mono">01 / Authorize</div><h2>Register the rule</h2><p>The owner signs the terms. Loom verifies the grant.</p></article>
      <article><div class="mono">02 / Execute</div><h2>Submit a due slot</h2><p>A worker leases the job, simulates the call and saves the signed transaction before broadcasting it.</p></article>
      <article><div class="mono">03 / Reconcile</div><h2>Check the chain</h2><p>The scanner replays logs after a chain reorg.</p></article>
    </aside>
    <svg viewBox="0 0 1138 602">${lifelines}${transfers}</svg>
  </section>`,
  "<b>Replay protection</b> &ensp; Workers can retry. Only one payment per slot can succeed on the canonical chain.",
);

// Keep the signed field list in sync with the deployed Solidity source.
const schema = readFileSync("contracts/src/Loom.sol", "utf8").match(/struct Permission \{[^}]*\}/)?.[0];
if (!schema) throw Error("Permission struct missing from Loom.sol");
const highlighted = schema
  .replace(/^ {8}/gm, "  ")
  .replace(/^ {4}\}/m, "}")
  .replace(/(struct|address(?:\[\])?|uint256(?:\[\])?)/g, "<em>$1</em>");

const contracts = plate(
  "02",
  "Smart contracts",
  "What a signature <span>authorizes</span>",
  `<section class="structure">
    <article class="schema">
      <div class="mono">EIP-712 typed data</div>
      <pre>${highlighted}</pre>
      <p>The digest binds every field to the chain ID and the vault contract address.</p>
    </article>
    <div class="checks">
      <article><h2><span>01</span>Activate a grant</h2><p>Loom checks the owner’s signature, vault, token, schedule and batch. It consumes the nonce and stores the rule.</p></article>
      <article><h2><span>02</span>Check a due slot</h2><p>Each call must match the next slot, executor policy and time window. The vault checks both the minimum balance and the cost of the batch.</p></article>
      <article><h2><span>03</span>Make the transfers</h2><p>Loom debits the vault and updates spending before paying the signed recipients. The next batch must fit the remaining time and budget.</p></article>
    </div>
    <div class="controls">
      <article><h2>Nonce control</h2><p>The owner can invalidate an unused nonce before anyone activates the signed rule.</p></article>
      <article><h2>Revocation</h2><p>The owner can revoke an active grant. A payment settled earlier remains effective.</p></article>
      <article><h2>Atomic batch</h2><p>If a transfer fails, the entire batch reverts, including the balance and slot updates.</p></article>
    </div>
    <svg viewBox="0 0 1448 585" stroke-width="2" fill="none">
      <path d="M443 40h56m-9-7 9 7-9 7" stroke="#bca0ff"/>
      ${[40, 241, 442].map((y) => `<path d="M1041 ${y}h59" stroke="#7ea69f" stroke-dasharray="4 5"/><circle cx="1104" cy="${y}" r="4" fill="#6be3bd"/>`).join("")}
    </svg>
  </section>`,
  "<b>Spending limit</b> &ensp; Grants share the vault balance. A scheduled transfer does not reserve funds.",
);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1600, height: 1000 },
    deviceScaleFactor: 1.25,
  });
  for (const [name, content] of Object.entries({ cover, architecture, contracts })) {
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>${style}</style>${content}`);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((image) => image.decode()));
      const figure = document.querySelector("section");
      if (
        figure &&
        figure.scrollHeight + figure.getBoundingClientRect().top >
          document.querySelector("footer").getBoundingClientRect().top
      )
        throw Error("Diagram overlaps its caption");
    });
    await page.screenshot({ path: join(output, `${name}.png`) });
  }
} finally {
  await browser.close();
}

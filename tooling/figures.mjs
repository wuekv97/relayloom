import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

// Compose the live console capture and two engineering figures using only local assets.
const output = process.argv[2] ?? "portfolio-assets";
const data = (file, type = "font/woff2") =>
  `data:${type};base64,${readFileSync(file).toString("base64")}`;
const geist = data("node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2");
const plex = data("node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2");
const mark = data("public/mark.svg", "image/svg+xml");
const screen = data("portfolio-assets/overview-1440.png", "image/png");
const brand = `<div class="brand"><img alt="" src="${mark}">Relayloom</div>`;
const style = `
@font-face{font-family:Geist;src:url("${geist}");font-weight:100 900}
@font-face{font-family:Plex;src:url("${plex}")}
:root{--ink:#20211f;--gray:#52524d;--red:#bc330c;--led:#ff4d18;--line:#b8b8b0;--shell:#efeee9}
*{box-sizing:border-box}
body,h1,h2,p{margin:0}
body{background:var(--shell);color:var(--ink);font:24px/1.35 Geist,sans-serif}
main{width:1600px;height:1000px;position:relative;overflow:hidden;padding:54px 70px}
.brand{font-size:45px;letter-spacing:-.062em;font-weight:625;display:flex;align-items:center;gap:.22em;line-height:1}
.brand img{width:1em;height:1em}
h1,h2{font-weight:560;letter-spacing:-.05em;line-height:1.04}
h1{font-size:68px;margin:48px 0}
p{color:var(--gray);letter-spacing:-.013em;line-height:1.37}
.mono{font:18px/1.3 Plex,monospace;text-transform:uppercase;letter-spacing:.035em}
header,footer{display:flex;align-items:center;gap:32px}
footer{position:absolute;bottom:48px;left:70px;right:70px;border-top:2px solid var(--ink);padding-top:24px;
 display:flex;align-items:center;gap:24px;font-size:21px;letter-spacing:-.012em}
footer .mono{color:#62625d;font-size:17px;margin-left:auto}
footer b{font-weight:590}
footer i{width:12px;height:12px;border-radius:50%;background:var(--led)}
/* The cover is a single aluminium panel with a recessed display, encoder and eight step keys. */
.cover{padding:0;background:linear-gradient(133deg,#f8f8f4,#e8e7e1 60%,#dbdad2)}
.cover header{position:absolute;top:46px;left:68px;gap:48px}
.cover .brand{font-size:86px}
.cover h1{font-size:35px;font-weight:465;letter-spacing:-.038em;margin:8px 0 0;padding:7px 0 7px 47px;
 border-left:2px solid #b5b4ac}
.bolt{position:absolute;border-radius:50%;width:18px;height:18px;background:conic-gradient(from 25deg,
 #b3b1a9,#f2f1e9 25%,#94928c,#ecebe5 69%,#a7a69c);
 box-shadow:inset 0 1px 2px #ffffff90,0 -1px 1px 1px #797872,0 1px 1px 1px #fff}
.bolt:before{content:"";position:absolute;inset:23%;background:#53534f;
 clip-path:polygon(25% 7%,75% 7%,100% 50%,75% 93%,25% 93%,0 50%);box-shadow:inset 0 4px 4px #272723}
.grille{position:absolute;right:83px;top:51px;width:210px;height:75px;
 background:radial-gradient(circle,#34342f 2px,#7c7b76 3px,#fffffc 3.9px,transparent 4.7px) 0 0/15px 15px}
/* Integer alignment at 1.25x maps the 1440-by-900 capture pixel for pixel. */
.display{position:absolute;top:176px;left:64px;padding:16px;border-radius:22px;background:#1a1b19;
 box-shadow:inset 0 0 0 2px #151613,inset 0 3px 4px 1px #595952,0 -3px 1px #94948c,0 2px 2px 1px #fffff9,0 0 1px 1px #4e4e47}
.display img{display:block;width:1152px;border-radius:10px}
.display:after{content:"";position:absolute;inset:16px;border-radius:10px;box-shadow:inset 0 2px 6px #03040059}
.controls{position:absolute;right:81px;top:170px;width:214px}
.dial{position:relative;height:219px}
.dial svg{width:220px;position:absolute;inset:0 auto auto -3px}
.knob,.knob:before,.knob:after{position:absolute;border-radius:50%}
.knob{inset:25px 22px 24px;background:repeating-conic-gradient(#4b4c46 0 .45deg,#161713 1.35deg,#0e0e0c 2deg,#393a36 2.85deg, #575752 3deg);
 box-shadow:0 1px 2px 2px #0e0e0b,0 4px 7px 3px #201e1860,3px 10px 12px #24221b68,9px 23px 26px #25251f38}
.knob:before,.knob:after{content:"";inset:-1px 2px 8px;
 background:linear-gradient(140deg,#ffffff33,#07080566 74%);box-shadow:0 4px 7px #0005}
.knob:after{inset:-5px 5px 13px;background:linear-gradient(152deg,#50504c,#262725 90%);
 box-shadow:inset 1px 2px 2px #aaa9a1,inset -2px -3px 3px #171815,0 1px 1px 1px #10110e}
.knob i{position:absolute;inset:0 0 18px;transform:rotate(46deg);z-index:1}
.knob i:before{content:"";position:absolute;top:-2px;left:81px;width:8px;height:36px;border-radius:2px;
 background:var(--led);box-shadow:0 1px 1px #151612,inset 0 1px 1px #ffbd91}
.labels{display:flex;justify-content:space-between;margin:-14px 15px 0;font-size:21px}
.labels b{font-weight:500;line-height:1;font-size:26px}
.keys{display:grid;grid-template-columns:repeat(2,1fr);gap:14px 12px;margin:38px 0 0}
.key{position:relative;height:82px;padding-bottom:7px;background:#a5a49d;border-radius:12px;
 box-shadow:0 0 0 2px #393933,0 1px 2px 2px white,0 4px 5px 1px #17181159,1px 8px 10px #201f162f}
.key div{display:grid;place-items:center;height:100%;padding-top:11px;font:26px Plex,monospace;
 background:linear-gradient(150deg,#faf9f4,#e2e1da);border-radius:11px;
 box-shadow:inset 2px 3px 1px #fffffb,inset -1px -2px 2px #cbc9c0,0 1px 1px #95948d}
.key div:before{content:"";position:absolute;top:12px;width:18px;height:4px;
 border-radius:1.5px;background:#a2a19a;box-shadow:inset 0 1px 1px #0004,0 1px 1px #fff}
.key.active{background:#a5340e}
.key.active div{background:linear-gradient(145deg,#ff6730,#ff4810);
 box-shadow:inset 2px 3px 1px #ff9466,inset -1px -2px 2px #e2450c,0 1px 1px #a5320d}
.key.active div:before{background:#fff5cb;box-shadow:0 0 4px #ffcb92,0 0 12px #ffea98}
.key.transport{margin-top:20px;background:#1a1b19}
.key.transport div{padding:0;background:linear-gradient(138deg,#53544f,#353632);
 box-shadow:inset 2px 3px 2px #787973,inset -1px -2px 2px #282826,0 1px 1px #161613}
.key.transport div:before{display:none}
/* Documentation uses the same display and panel markings as the sequencer. */
.index{background:linear-gradient(145deg,#383933,#181916);border-radius:8px;
 padding:8px 17px;box-shadow:inset 0 2px 4px #0e0e0e,0 1px 2px #fff}
.index svg{display:block;width:44px;height:36px;fill:#ff994e}
.plate{background:linear-gradient(120deg,#f6f5f0,#ebeae4)}
.plate h1{font-size:69px;letter-spacing:-.052em;margin:40px 0 48px}
.section-label{font:18px Plex,monospace;text-transform:uppercase;letter-spacing:.06em;margin-left:auto}
.sequence{display:grid;grid-template-columns:322px 1138px;height:600px}
.sequence aside{padding:60px 30px 0 0}
.plate article{padding-top:17px;border-top:1px solid #a6a69e}
.plate h2{display:flex;align-items:center;gap:14px;font-size:30px;letter-spacing:-.034em;margin-bottom:12px}
.plate h2 em{font:20px/1 Plex,monospace;color:var(--red);letter-spacing:0}
.sequence aside article:first-child{height:177px}
.sequence aside article:nth-child(2){height:236px}
.sequence p{font-size:20px}
.sequence svg{display:block}
.sequence text{text-anchor:middle;fill:var(--ink);font:21px Geist,sans-serif;letter-spacing:-.015em}
.sequence text.lane{font-weight:510;font-size:24px;letter-spacing:-.02em;fill:#faf9f1}
.structure{position:relative;display:grid;grid-template-columns:425px 484px 405px;gap:73px;height:600px}
.structure svg{position:absolute;inset:0;pointer-events:none}
.schema{border-radius:13px;
 background:radial-gradient(#ffffff09 1.1px,transparent 1.2px) 0 0/5px 5px,linear-gradient(130deg,#30312d,#191a18);
 box-shadow:inset 0 0 0 3px #161714,inset 0 3px 7px 3px #0009,0 2px 1px #fff;
 color:#f8f6e8;padding:26px 30px}
.schema .mono{color:#ff994e;font-size:17px;display:flex;justify-content:space-between}
.schema pre{margin:21px 0 23px;font:22px/1.39 Plex,monospace;letter-spacing:-.03em}
.schema pre em{color:#ffa766;font-style:normal}
.schema p{padding-top:15px;border-top:1px solid #60615a;font-size:19.5px;color:#d9d9cf}
.structure article{height:200px;padding-top:23px}
.structure article p{font-size:22px}
.structure h2{margin-bottom:16px}
.guards h2{font-weight:540}
.guards article{border-color:var(--line)}
`;
const ticks = Array.from({ length: 61 }, (_, index) => {
  const major = index % 5 === 0;
  return `<path transform="rotate(${(index - 30) * 4.5})" d="M0 -94v-${major ? 15 : 7}" stroke-width="${major ? 2.8 : 1.5}"/>`;
}).join("");
const steps = Array.from(
  { length: 8 },
  (_, index) => `<div class="key${index === 0 ? " active" : ""}"><div>0${index + 1}</div></div>`,
).join("");
const transport = ["M5 4l21 12L5 28z", "M4 5h8v22H4zM20 5h8v22h-8z"]
  .map(
    (path) =>
      `<div class="key transport"><div><svg width="32" height="32" fill="#faf8ef"><path d="${path}"/></svg></div></div>`,
  )
  .join("");
const cover = `
<main class="cover">
  <header>${brand}<h1>Recurring token payments</h1></header>
  <div class="grille"></div>
  ${["top", "bottom"].flatMap((y) => ["left", "right"].map((x) => `<span class="bolt" style="${y}:20px;${x}:20px"></span>`)).join("")}
  <div class="display"><img src="${screen}" alt="Relayloom console"></div>
  <aside class="controls">
    <div class="dial">
      <svg viewBox="-110 -110 220 220" stroke="#262622">${ticks}</svg>
      <div class="knob"><i></i></div>
    </div>
    <div class="labels"><b>−</b><span class="mono">Amount</span><b>+</b></div>
    <div class="keys">${steps}${transport}</div>
  </aside>
</main>`;

function plate(index, label, title, diagram, note) {
  // Nine-row dot matrix, like the console’s numeric readout.
  const digits = [
    [14, 17, 17, 17, 17, 17, 17, 17, 14],
    [4, 12, 20, 4, 4, 4, 4, 4, 31],
    [14, 17, 1, 1, 2, 4, 8, 16, 31],
  ];
  const display = [0, index]
    .flatMap((digit, x) =>
      digits[digit].flatMap((mask, y) =>
        Array.from({ length: 5 }, (_, bit) =>
          mask & (16 >> bit) ? `<circle cx="${2 + (x * 6 + bit) * 4}" cy="${2 + y * 4}" r="1.5"/>` : "",
        ),
      ),
    )
    .join("");
  return `<main class="plate">
    <header>${brand}<span class="section-label">${label}</span>
      <span class="index"><svg viewBox="0 0 44 36">${display}</svg></span>
    </header>
    <h1>${title}</h1>
    ${diagram}
    <footer><i></i>${note}<span class="mono">Halcyon Labs</span></footer>
  </main>`;
}

// Lifelines represent participants. A row is a directed message, ordered top to bottom.
const participants = ["Owner wallet", "Loom vault", "Engine", "PostgreSQL"];
const messages = [
  [0, 1, "Signed permission"],
  [1, 2, "Activated log"],
  [2, 3, "Checkpoint + job"],
  [3, 2, "Leased job"],
  [2, 1, "Simulate execution"],
  [2, 3, "Store signed transaction"],
  [2, 1, "Submit execution"],
  [1, 2, "Executed log"],
  [2, 3, "Record confirmation"],
];
const x = (participant) => 137 + 288 * participant;
const lifelines = participants
  .map(
    (label, i) => `<g transform="translate(${x(i)} 0)">
  <rect x="-137" y="0" width="274" height="60" rx="8" fill="#262723"/>
  <text class="lane" y="39">${label}</text>
  <path d="M0 60V598" stroke="#82837c" stroke-width="1.5" stroke-dasharray="4 6"/>
</g>`,
  )
  .join("");
const transfers = messages
  .map(([from, to, label], i) => {
    const y = 107 + i * 59;
    const direction = from < to ? 1 : -1;
    return `<g transform="translate(0 ${y})">
    <text x="${(x(from) + x(to)) / 2}" y="-12">${label}</text>
    <path d="M${x(from)} 0 H${x(to) - direction * 8}" stroke="#292a26" stroke-width="2.2"/>
    <circle cx="${x(from)}" r="5" fill="#252622"/>
    <path d="M${x(to)} 0l${direction * -17} -9v18z" fill="#fa4b16"/>
  </g>`;
  })
  .join("");
const architecture = plate(
  1,
  "System architecture",
  "From signature to settlement",
  `<section class="sequence">
    <aside>
      <article><h2><em>01</em>Activation</h2><p>The owner signs a rule. Loom verifies the signature and the engine indexes the new grant.</p></article>
      <article><h2><em>02</em>Execution</h2><p>A worker leases a job, simulates the call and saves the signed transaction before sending it to the network.</p></article>
      <article><h2><em>03</em>Settlement</h2><p>The scanner checks receipts and replays events after a chain reorganization.</p></article>
    </aside>
    <svg viewBox="0 0 1138 602">
      <path d="M0 237H1138M0 473H1138" stroke="#cacac1"/>
      ${lifelines}${transfers}
    </svg>
  </section>`,
  "<b>Replay protection</b> Workers can retry. Only one payment per slot can succeed on the canonical chain.",
);

// Keep the signed field list in sync with the deployed Solidity source.
const schema = readFileSync("contracts/src/Loom.sol", "utf8").match(/struct Permission \{[^}]*\}/)?.[0];
if (!schema) throw Error("Permission struct missing from Loom.sol");
const highlighted = schema
  .replace(/^ {8}/gm, "  ")
  .replace(/^ {4}\}/m, "}")
  .replace(/(struct|address(?:\[\])?|uint256(?:\[\])?)/g, "<em>$1</em>");

const contracts = plate(
  2,
  "Smart contracts",
  "What a signature authorizes",
  `<section class="structure">
    <div class="schema">
      <div class="mono">Loom.sol <span>EIP-712</span></div>
      <pre>${highlighted}</pre>
      <p>The digest binds every field to the chain ID and the vault contract address.</p>
    </div>
    <div>
      <article><h2><em>01</em>Activate a grant</h2><p>Loom checks the owner’s signature, vault, token, schedule and batch. It consumes the nonce and stores the rule.</p></article>
      <article><h2><em>02</em>Check a due slot</h2><p>Each call must match the next slot, executor policy and time window. Loom checks the minimum balance and the cost of the batch.</p></article>
      <article><h2><em>03</em>Make the transfers</h2><p>Loom debits the vault and updates spending before paying the signed recipients. The next batch must fit the remaining time and budget.</p></article>
    </div>
    <div class="guards">
      <article><h2>Nonce control</h2><p>The owner can invalidate an unused nonce before anyone activates the signed rule.</p></article>
      <article><h2>Revocation</h2><p>Revoking a grant stops future payments. It cannot reverse earlier transfers.</p></article>
      <article><h2>Atomic batch</h2><p>If a transfer fails, the entire batch reverts, including the balance and slot updates.</p></article>
    </div>
    <svg viewBox="0 0 1460 600" stroke-width="2" fill="none">
      <path d="M425 39H461V439" stroke="#20211f"/>
      ${[39, 239, 439]
        .map(
          (y) => `<g transform="translate(0 ${y})">
        <path d="M461 0h19" stroke="#20211f"/>
        <path d="M489 0l-14 -7v14z" fill="#fa4b16"/>
        <path d="M982 0h54" stroke="#999991" stroke-dasharray="4 5"/>
        <circle cx="1037" r="4" fill="#fa4b16"/>
      </g>`,
        )
        .join("")}
    </svg>
  </section>`,
  "<b>Spending limit</b> Grants share the vault balance. A scheduled transfer does not reserve funds.",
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
      const capture = document.querySelector(".display img");
      if (
        capture &&
        (capture.naturalWidth !== 1440 ||
          capture.naturalHeight !== 900 ||
          capture.naturalWidth !== capture.clientWidth * devicePixelRatio ||
          capture.naturalHeight !== capture.clientHeight * devicePixelRatio)
      )
        throw Error("The cover requires a native 1440 × 900 console screenshot");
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

import "@fontsource-variable/geist";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "./about.css";
import { ArrowDown, ArrowUpRight, Check, ChevronDown, Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

// A woven figure eight. Depth changes the apparent width and colour of each
// strand. The crossing is painted back to front so it reads as a single loop.
const { sin, cos, exp, PI, hypot } = Math;
function thread(t: number, s: number) {
  const x = 314 * sin(t),
    y = 126 * sin(2 * t);
  const dx = 314 * cos(t),
    dy = 252 * cos(2 * t);
  const twist = 2 * t + 0.45;
  const depth = (s - 0.5) * 140 * cos(twist);
  const offset =
    ((s - 0.5) * 144 * sin(twist) + 20 * cos(twist) * (2 * s - 1) ** 2) *
    (1 - 0.28 * cos(t * 2 + 1.65) ** 8);
  const scale = 1 + (cos(t) * 95 + depth) / 900;
  const u = (x - (offset * dy) / hypot(dx, dy)) * scale;
  const v = (y + (offset * dx) / hypot(dx, dy)) * scale;
  return [405 + u * 0.863 + v * 0.505, 346 + v * 0.863 - u * 0.505];
}
function paint(output: HTMLCanvasElement) {
  const canvas = document.createElement("canvas");
  canvas.width = 1600;
  canvas.height = 1380;
  const c = canvas.getContext("2d");
  if (!c) return;
  c.scale(2, 2);
  let seed = 3412;
  function random() {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function glow(x: number, y: number, width: number, height: number, color: string, opacity: number) {
    if (!c) return;
    c.save();
    c.translate(x, y);
    c.scale(width, height);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, color);
    g.addColorStop(1, color + "00");
    c.globalAlpha = opacity;
    c.fillStyle = g;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  }
  c.globalCompositeOperation = "lighter";
  glow(445, 311, 352, 300, "#351974", 0.42);
  glow(252, 489, 228, 175, "#4832b9", 0.31);
  glow(575, 214, 220, 217, "#6432c8", 0.27);
  for (let i = 0; i < 1200; i++) {
    const x = random() * 800,
      y = random() * 690,
      r = random() ** 7;
    const falloff = exp(-(((x - 410) / 307) ** 2 + ((y - 335) / 290) ** 2));
    glow(x, y, 0.5 + r, 0.5 + r, "#dfd2ff", falloff * (0.34 + r * 0.56));
    if (r > 0.93) glow(x, y, 7, 7, "#9472ff", falloff * 0.48);
  }
  const half = PI / 2;
  function point(p: Path2D, t: number, s: number, first = false) {
    const [x, y] = thread(t, s);
    if (first) p.moveTo(x, y);
    else p.lineTo(x, y);
  }
  for (const start of [half - 0.23, -half - 0.23]) {
    const backdrop = new Path2D();
    for (let i = 0; i <= 200; i++) point(backdrop, start + (PI * i) / 200, 0, i === 0);
    for (let i = 200; i >= 0; i--) point(backdrop, start + (PI * i) / 200, 1);
    backdrop.closePath();
    c.globalAlpha = 0.94;
    c.globalCompositeOperation = "source-over";
    const occlusion = c.createRadialGradient(400, 345, 0, 400, 345, 340);
    occlusion.addColorStop(0.35, "#110d23");
    occlusion.addColorStop(0.78, "#110d2300");
    c.fillStyle = occlusion;
    c.fill(backdrop);
    c.globalCompositeOperation = "lighter";
    for (let strand = -13; strand <= 95; strand++) {
      const s = strand / 82;
      const fine = s < 0 || s > 1;
      const strength = fine ? 0.04 + 0.17 * random() : 0.43 + 0.58 * random();
      for (let arc = 0; arc < 12; arc++) {
        const a = start + (PI * arc) / 12,
          b = a + PI / 12;
        const path = new Path2D();
        for (let j = 0; j <= 16; j++) point(path, a + ((b - a) * j) / 16, s, j === 0);
        const [x, y] = thread(a, s),
          [x2, y2] = thread(b, s);
        const gradient = c.createLinearGradient(x, y, x2, y2);
        for (let j = 0; j <= 5; j++) {
          const t = a + ((b - a) * j) / 5;
          const light = 0.5 + 0.5 * cos(t - 0.65);
          const pearl = ((1 + sin(5 * t - 2.2 * s + 0.7)) / 2) ** 6;
          const rim = 0.36 * (s < 0.04 || s > 0.96 ? 1 : 0);
          const shade =
            strength * (0.22 + 0.25 * light + 0.28 * sin(s * 4.6 - 0.6) + rim + 0.38 * pearl);
          const color = [
            115 + 40 * light + 75 * pearl,
            71 + 54 * light + 112 * pearl,
            242 + 12 * light + 20 * pearl,
          ];
          gradient.addColorStop(
            j / 5,
            "rgb(" + color.map((k) => Math.round(Math.max(0, Math.min(255, k * shade)))).join(",") + ")",
          );
        }
        c.strokeStyle = gradient;
        c.globalAlpha = 1;
        c.lineWidth = fine ? 0.68 : 1.04;
        c.stroke(path);
        c.globalAlpha = 0.097;
        c.lineWidth = 4;
        c.stroke(path);
      }
    }
  }
  // Supersample the fine wires before motion to avoid aliasing on narrow screens.
  const display = output.getContext("2d");
  if (!display) return;
  const resize = () => {
    const width = Math.min(1600, Math.ceil(output.clientWidth * window.devicePixelRatio));
    output.width = width;
    output.height = Math.round((width * 690) / 800);
    display.imageSmoothingQuality = "high";
    display.drawImage(canvas, 0, 0, width, output.height);
  };
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(output);
  return () => observer.disconnect();
}
function Weave() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [paused, setPaused] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    if (ref.current) return paint(ref.current);
  }, []);
  return (
    <div className="sculpture" data-paused={paused}>
      <div className="filaments" aria-hidden="true">
        <canvas ref={ref} width={1600} height={1380} />
        <svg aria-hidden="true" viewBox="0 0 800 690">
          {[0.08, 0.32, 0.72, 0.95].map((s, i) => (
            <path
              key={s}
              d={Array.from(
                { length: 260 },
                (_, j) => (j ? "L" : "M") + thread(-1.6 + (j / 259) * PI, s).join(" "),
              ).join(" ")}
              pathLength="100"
              style={{ animationDelay: -i * 1.35 + "s" }}
            />
          ))}
        </svg>
      </div>
      <button
        className="motion"
        onClick={() => setPaused(!paused)}
        aria-label={paused ? "Play animation" : "Pause animation"}
      >
        {paused ? <Play /> : <Pause />}
      </button>
    </div>
  );
}

const phases = [
  [
    "Sign a rule",
    "Choose who gets paid, how often and how much. Sign the exact terms in your wallet and activate them onchain.",
  ],
  [
    "Run on schedule",
    "A worker submits each due payment. The vault checks the schedule and limits onchain before it transfers any tokens.",
  ],
  [
    "Trace each transfer",
    "Follow the transaction from its first attempt to confirmation. Revoke the rule to stop future transfers.",
  ],
];
const answers = [
  [
    "Who controls my vault?",
    "Your wallet can withdraw available funds at any time. An executor can only send the amounts you authorized to the specified recipients. A scheduled payment doesn’t reserve funds.",
  ],
  [
    "What happens if a payment is late?",
    "A worker can retry while the signed window is open. The next interval starts when the payment runs. Missed payments don’t stack up.",
  ],
  [
    "Can I change a signed rule?",
    "Revoke the active rule and sign a new one. Revocation is permanent once settled. A payment that settles ahead of the revocation can still go through.",
  ],
  [
    "Does the console use real funds?",
    "The local console runs on a disposable Anvil chain. Its dUSD test token has no backing. Use the built-in wallet to try a payment without connecting a funded account.",
  ],
];
function Scale({
  label,
  value,
  max,
  min,
  step,
  set,
}: {
  label: string;
  value: number;
  max: number;
  min: number;
  step: number;
  set: (n: number) => void;
}) {
  return (
    <label className="control">
      {label}
      <b>
        {value.toLocaleString("en-US")} <span>dUSD</span>
      </b>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        aria-valuetext={value + " dUSD"}
        onChange={(e) => set(e.target.valueAsNumber)}
        style={{ backgroundSize: ((value - min) / (max - min)) * 100 + "% 100%" }}
      />
    </label>
  );
}
function example(amount: number, cap: number, minimum: number) {
  let balance = 2000n;
  let paid = 0;
  let reason = "The eight-week window ends.";
  for (let week = 1; week <= 8; week++) {
    if (2000n - balance + BigInt(amount) > BigInt(cap)) {
      reason = "Another transfer would exceed the spending cap.";
      break;
    }
    if (balance < BigInt(minimum)) {
      reason = "The vault is below the pre-payment minimum.";
      break;
    }
    if (balance < BigInt(amount)) {
      reason = "The vault can’t cover another full payment.";
      break;
    }
    balance -= BigInt(amount);
    paid++;
  }
  return { balance, paid, reason };
}
function Simulator() {
  const [amount, setAmount] = useState(250);
  const [cap, setCap] = useState(1500);
  const [minimum, setMinimum] = useState(0);
  const { balance, paid, reason } = example(amount, cap, minimum);
  return (
    <section id="simulator" className="simulator">
      <div>
        <span className="kicker">Rule simulator</span>
        <h2>When do payments stop?</h2>
        <p>
          Start with 2,000 dUSD and eight weekly payments. Change the terms to see how far the rule can
          run.
        </p>
        <div className="controls">
          <Scale label="Weekly payment" value={amount} min={25} max={500} step={25} set={setAmount} />
          <Scale label="Spending cap" value={cap} min={500} max={4000} step={100} set={setCap} />
          <Scale
            label="Minimum before payment"
            value={minimum}
            min={0}
            max={2500}
            step={100}
            set={setMinimum}
          />
        </div>
      </div>
      <div className="estimate">
        <div className="tools">
          Payment preview
          <button
            onClick={() => {
              setAmount(250);
              setCap(1500);
              setMinimum(0);
            }}
          >
            <RotateCcw /> Reset
          </button>
        </div>
        <div aria-live="polite" aria-atomic="true">
          <strong>
            {(2000n - balance).toLocaleString("en-US")} <span>dUSD</span>
          </strong>
          <p>{paid} of 8 payments</p>
          <ol aria-hidden="true">
            {Array.from({ length: 8 }, (_, i) => i + 1).map((week) => (
              <li key={week} data-paid={week <= paid}>
                <span>{week <= paid ? <Check /> : "–"}</span>W{week}
              </li>
            ))}
          </ol>
          <p className="reason">{reason}</p>
          <p>
            Remaining balance <b>{balance.toLocaleString("en-US")} dUSD</b>
          </p>
        </div>
        <small>
          Local calculation only. Assumes on-time execution, no deposits and no other withdrawals.
        </small>
      </div>
    </section>
  );
}
function About() {
  return (
    <>
      <header className="wrap" id="top">
        <a href="#top" className="brand">
          <img alt="" src="/mark.svg" />
          Relayloom
        </a>
        <nav>
          <a href="#how">How it works</a>
          <a href="#simulator">Simulator</a>
          <a href="#faq">FAQ</a>
        </nav>
        <a href="/" className="launch">
          Launch console <ArrowUpRight />
        </a>
      </header>
      <main className="wrap">
        <section className="hero">
          <div className="intro">
            <span className="kicker">Programmable payments</span>
            <h1>
              Sign once.
              <br />
              <span>Pay on repeat.</span>
            </h1>
            <p>
              Schedule token transfers from your vault. Set the recipient, timing and spending cap in one
              signed rule.
            </p>
            <div className="actions">
              <a href="/" className="primary">
                Launch console <ArrowUpRight />
              </a>
              <a href="#simulator">
                Try a rule <ArrowDown />
              </a>
            </div>
            <small>Test environment · No real funds</small>
          </div>
          <Weave />
        </section>
        <section id="how" aria-label="How it works">
          {phases.map(([title, text], i) => (
            <article key={title}>
              <span className="number">0{i + 1}</span>
              <h2>{title}</h2>
              <p>{text}</p>
            </article>
          ))}
        </section>
        <Simulator />
        <section id="faq">
          <h2>Common questions</h2>
          <div>
            {answers.map(([question, answer]) => (
              <details key={question}>
                <summary>
                  {question}
                  <ChevronDown />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <footer className="wrap">
        <a href="#top" className="brand">
          <img alt="" src="/mark.svg" />
          Relayloom
        </a>
        <a href="/" className="launch">
          Launch console <ArrowUpRight />
        </a>
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<About />);

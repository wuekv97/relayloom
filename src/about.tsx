import "@fontsource-variable/geist";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "./about.css";
import { ArrowDown, ArrowUpRight, Plus, RotateCcw } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { payment, Sequencer } from "./Sequencer";

const answers = [
  [
    "How does a schedule work?",
    "Choose the wallets, amounts and payment interval. Sign the rule in your wallet. When a payment is due, the vault checks your balance and spending cap before sending the whole batch in one transaction.",
  ],
  [
    "Who controls my vault?",
    "Only you can withdraw from your vault. Scheduled payments draw from the available balance, so you can still withdraw funds before a payment is due.",
  ],
  [
    "What happens if a payment is late?",
    "The worker can retry until your rule expires. If a weekly payment runs two days late, the next payment is due a week after it goes through.",
  ],
  [
    "Can I change a signed rule?",
    "Revoke the rule and sign a new one. Revocation stops future payments once confirmed. It can’t reverse a transfer that went through first.",
  ],
  [
    "Does the console use real funds?",
    "No. The console uses dUSD, a test token with no monetary value. The local Anvil network includes a funded wallet so you can try a payment without using your own.",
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
function Logo() {
  return (
    <a href="#top" className="brand">
      <img alt="" src="/mark.svg" />
      Relayloom
    </a>
  );
}

function About() {
  const [amount, setAmount] = useState(250);
  const [cap, setCap] = useState(1500);
  const [minimum, setMinimum] = useState(0);
  const { balance, paid, reason } = example(amount, cap, minimum);

  return (
    <>
      <header className="wrap" id="top">
        <Logo />
        <nav>
          <a href="#simulator">Simulator</a>
          <a href="#faq">FAQ</a>
          <a href="/" className="launch">
            Console <ArrowUpRight />
          </a>
        </nav>
      </header>
      <main>
        <section className="hero wrap">
          <div className="intro">
            <h1>
              Recurring <br />
              token <br />
              payments<span>.</span>
            </h1>
            <p>
              Pay up to 16 wallets on a schedule. Set a spending cap and sign once. You can cancel at any
              time.
            </p>
            <div className="actions">
              <a href="/" className="primary">
                Launch console <ArrowUpRight />
              </a>
              <a href="#simulator">
                Try a schedule <ArrowDown />
              </a>
            </div>
          </div>
          <Sequencer amount={amount} setAmount={setAmount} paid={paid} />
        </section>
        <section id="simulator" className="wrap">
          <div className="section-title">
            <h2>Payment simulator</h2>
            <button
              type="button"
              onClick={() => {
                setAmount(250);
                setCap(1500);
                setMinimum(0);
              }}
            >
              <RotateCcw /> Reset
            </button>
          </div>
          <div className="simulation">
            <div className="controls">
              <p>
                Start with 2,000 dUSD in the vault. Adjust the weekly payment and see when the schedule
                stops.
              </p>
              <Scale label="Weekly payment" value={amount} {...payment} set={setAmount} />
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
            <div className="estimate" aria-live="polite" aria-atomic="true">
              <div className="summary">
                Total paid <span>{paid} of 8 payments</span>
              </div>
              <strong>
                {(2000n - balance).toLocaleString("en-US")} <span>dUSD</span>
              </strong>
              <ol aria-hidden="true">
                {Array.from({ length: 8 }, (_, i) => i + 1).map((week) => (
                  <li key={week} data-paid={week <= paid}>
                    W{week}
                  </li>
                ))}
              </ol>
              <p className="reason">{reason}</p>
              <p className="summary">
                Remaining balance <b>{balance.toLocaleString("en-US")} dUSD</b>
              </p>
            </div>
          </div>
          <p className="note">This preview assumes on-time payments and no other vault activity.</p>
        </section>
        <section id="faq" className="wrap">
          <h2>Common questions</h2>
          <div>
            {answers.map(([question, answer]) => (
              <details key={question}>
                <summary>
                  {question}
                  <Plus />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <footer className="wrap">
        <Logo />
        <a href="/" className="launch">
          Console <ArrowUpRight />
        </a>
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<About />);

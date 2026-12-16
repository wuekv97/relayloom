import "@fontsource-variable/geist";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "./about.css";
import { ArrowDown, ArrowUp, ArrowUpRight, Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Manual } from "./Manual";
import { Mixer } from "./Mixer";
import { consolePath, liveTestnet, plannerOnly, testnetName, walletReadOnly } from "./routes";
import { defaults, simulate, type Transport, weeks } from "./Schedule";
import { Sequencer } from "./Sequencer";

function Logo() {
  return (
    <a href="#top" className="brand">
      <img alt="" src="/mark.svg" />
      Relayloom
    </a>
  );
}

// The two instruments share a playhead. Only run its clock while one of
// the two readouts is on screen. Inspecting a week latches both displays.
function useTransport(): Transport {
  const [week, setWeek] = useState(3);
  const [playing, setPlaying] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const displays = new Set<Element>();
    const observer = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (isIntersecting) displays.add(target);
        else displays.delete(target);
      }
      setVisible(displays.size > 0);
    });
    for (const view of document.querySelectorAll(".instrument, .scope")) observer.observe(view);
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const pause = () => setPlaying(false);
    media.addEventListener("change", pause);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", pause);
    };
  }, []);
  useEffect(() => {
    if (!visible || !playing) return;
    const id = window.setInterval(() => setWeek((w) => (w % weeks.length) + 1), 1650);
    return () => window.clearInterval(id);
  }, [playing, visible]);
  return {
    week,
    playing,
    choose(w) {
      setPlaying(false);
      setWeek(w);
    },
    toggle() {
      setPlaying((p) => !p);
    },
  };
}
function About() {
  const [settings, setSettings] = useState(defaults);
  const transport = useTransport();
  const sequence = simulate(settings);
  const target = plannerOnly
    ? consolePath +
      "#amount=" +
      settings.amount +
      "&cap=" +
      settings.cap +
      "&minimum=" +
      settings.minimum
    : consolePath;
  const update = (patch: Partial<typeof settings>) => setSettings((s) => ({ ...s, ...patch }));

  return (
    <>
      <header className="wrap" id="top">
        <Logo />
        <nav className={walletReadOnly || liveTestnet ? "wallet-nav" : undefined}>
          <a href="#simulator">Mixer</a>
          <a href="#faq">Manual</a>
          {walletReadOnly || liveTestnet ? (
            <>
              <a href={consolePath} className="console-link">
                Console
              </a>
              <a href={consolePath + "#connect"} className="launch">
                <Wallet /> Connect wallet
              </a>
            </>
          ) : (
            <a href={target} className="launch">
              {plannerOnly ? "Planner" : "Console"} <ArrowUpRight />
            </a>
          )}
        </nav>
      </header>
      <main>
        <section className="hero wrap">
          <div className="intro">
            <h1>
              Recurring <br />
              {plannerOnly ? "payment" : "token"} <br />
              {plannerOnly ? "planner" : "payments"}
              <span>.</span>
            </h1>
            <p>
              {plannerOnly
                ? "Plan USDC payments for up to 16 recipients. Check your totals and export the dates to your calendar."
                : liveTestnet
                  ? "Schedule dUSD payments to up to 16 wallets on " +
                    testnetName +
                    ". Test tokens have no monetary value."
                  : walletReadOnly
                    ? "Set a payment schedule for up to 16 wallets. Check each transfer against your balance and spending cap."
                    : "Pay up to 16 wallets on a schedule. Set a spending cap and sign once. You can cancel at any time."}
            </p>
            <div className="actions">
              <a href={target} className="primary">
                {plannerOnly ? "Open planner" : "Launch console"} <ArrowUpRight />
              </a>
              <a href="#simulator">
                Try a schedule <ArrowDown />
              </a>
            </div>
          </div>
          <Sequencer
            amount={settings.amount}
            setAmount={(amount) => update({ amount })}
            sequence={sequence}
            transport={transport}
          />
        </section>
        <Mixer {...{ settings, update, sequence, transport }} />
        <Manual />
      </main>
      <footer>
        <div className="wrap rear-panel">
          <Logo />
          <div className="speaker" aria-hidden="true" />
          <div className="power">
            <a href="#top" aria-label="Back to top" title="Back to top">
              <ArrowUp />
            </a>
            <a href={target} className="primary">
              {plannerOnly ? "Open planner" : "Open console"} <ArrowUpRight />
            </a>
          </div>
        </div>
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<About />);

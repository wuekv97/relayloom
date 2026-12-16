import "@fontsource-variable/geist";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "./about.css";
import { ArrowDown, ArrowUp, ArrowUpRight } from "lucide-react";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Manual } from "./Manual";
import { Mixer } from "./Mixer";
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
  const update = (patch: Partial<typeof settings>) => setSettings((s) => ({ ...s, ...patch }));

  return (
    <>
      <header className="wrap" id="top">
        <Logo />
        <nav>
          <a href="#simulator">Mixer</a>
          <a href="#faq">Manual</a>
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
            <a href="/" className="primary">
              Open console <ArrowUpRight />
            </a>
          </div>
        </div>
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<About />);

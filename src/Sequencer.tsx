import { useEffect, useRef, useState } from "react";
import { DisplayNumber } from "./DisplayNumber";
import "./sequencer.css";

const weeks = Array.from({ length: 8 }, (_, i) => i + 1);
const ticks = Array.from({ length: 39 }, (_, i) => i - 19);

export const payment = { min: 25, max: 500, step: 25 };

function Dial({ amount, setAmount }: { amount: number; setAmount: (value: number) => void }) {
  const grip = useRef<{ amount: number; x: number; y: number; id: number } | null>(null);
  const position = (amount - payment.min) / (payment.max - payment.min);
  return (
    <div className="dial">
      <svg viewBox="0 0 200 200" aria-hidden="true">
        {ticks.map((tick) => (
          <path
            key={tick}
            transform={`rotate(${tick * 7.5} 100 100)`}
            d={tick % 2 === 0 ? "M100 1v6" : "M100 1v11"}
            stroke={tick % 2 === 0 ? "#767571" : "#333330"}
            strokeWidth={tick % 2 === 0 ? 1 : 2.5}
          />
        ))}
      </svg>
      <span className="knurl">
        <span className="dial-face">
          <i style={{ transform: `rotate(${(position - 0.5) * 285}deg)` }} />
        </span>
      </span>
      <input
        type="range"
        aria-label="Amount dial"
        aria-valuetext={amount + " dUSD per week"}
        title="Drag to change the weekly payment"
        {...payment}
        value={amount}
        onChange={(e) => setAmount(e.target.valueAsNumber)}
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return;
          e.preventDefault();
          e.currentTarget.focus({ preventScroll: true });
          e.currentTarget.setPointerCapture(e.pointerId);
          grip.current = { amount, x: e.clientX, y: e.clientY, id: e.pointerId };
        }}
        onPointerMove={(e) => {
          const start = grip.current;
          if (!start || start.id !== e.pointerId) return;
          const delta = e.clientX - start.x + (start.y - e.clientY);
          const stepCount = Math.round(delta / 12);
          setAmount(
            Math.max(payment.min, Math.min(payment.max, start.amount + stepCount * payment.step)),
          );
        }}
        onPointerUp={(e) => {
          const start = grip.current;
          if (!start || start.id !== e.pointerId) return;
          if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 4) {
            const rect = e.currentTarget.getBoundingClientRect();
            const direction = e.clientX < rect.left + rect.width / 2 ? -1 : 1;
            setAmount(
              Math.max(payment.min, Math.min(payment.max, start.amount + direction * payment.step)),
            );
          }
          grip.current = null;
        }}
        onLostPointerCapture={() => {
          grip.current = null;
        }}
      />
      <span className="dial-label" aria-hidden="true">
        Amount
      </span>
    </div>
  );
}

export function Sequencer({
  amount,
  setAmount,
  paid,
}: {
  amount: number;
  setAmount: (value: number) => void;
  paid: number;
}) {
  const box = useRef<HTMLElement>(null);
  const [week, setWeek] = useState(3);
  const [playing, setPlaying] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    if (box.current) observer.observe(box.current);
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const pause = () => setPlaying(false);
    media.addEventListener("change", pause);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", pause);
    };
  }, []);
  useEffect(() => {
    if (!playing || !visible) return;
    const id = window.setInterval(() => setWeek((w) => (w % weeks.length) + 1), 1650);
    return () => window.clearInterval(id);
  }, [playing, visible]);
  const remaining = (2000 - Math.min(paid, week) * amount).toLocaleString("en-US");
  return (
    <figure className="instrument" ref={box} aria-label="Eight-week payment preview">
      <div className="hardware">
        <div className="faceplate">
          <div className="silk" aria-hidden="true">
            <img src="/mark.svg" alt="" />
            Relayloom
            <div className="vent" />
            <span>PS–08</span>
          </div>
          <div className="glass">
            <div className="display" aria-hidden="true">
              <div className="lcd-top">
                <span>Weekly</span>
                <div className="meter">
                  {weeks.map((w) => (
                    <i key={w} data-on={w <= paid} data-pointer={w === week} />
                  ))}
                </div>
              </div>
              <div className="numerals">
                <DisplayNumber value={amount.toFixed(2)} />
                <span>dUSD</span>
              </div>
              <div className="lcd-bottom">
                <span>
                  {week > paid ? "W" : "Week "}
                  {String(week).padStart(2, "0")}
                  {week > paid ? " HOLD" : ""}
                </span>
                <span>Bal {remaining}</span>
              </div>
            </div>
            <span className="sr-only" aria-live={playing ? "off" : "polite"}>
              Week {week}. {week <= paid ? amount + " dUSD paid." : "No payment."} Balance {remaining}{" "}
              dUSD.
            </span>
          </div>
          <Dial amount={amount} setAmount={setAmount} />
          <div className="keyboard">
            {weeks.map((w) => (
              <button
                key={w}
                type="button"
                className="pad"
                aria-label={`Inspect week ${w}`}
                title={`Week ${w} · ${w <= paid ? amount + " dUSD" : "No payment"}`}
                aria-pressed={week === w}
                data-enabled={w <= paid}
                onClick={() => {
                  setPlaying(false);
                  setWeek(w);
                }}
              >
                <span>
                  <i />
                  {w}
                </span>
              </button>
            ))}
            <button
              type="button"
              className="pad transport"
              aria-label={playing ? "Pause sequence" : "Play sequence"}
              title={playing ? "Pause sequence" : "Play sequence"}
              onClick={() => setPlaying(!playing)}
            >
              <span>
                <svg aria-hidden="true" viewBox="0 0 24 24">
                  {playing ? <path d="M5 3h5v18H5zm9 0h5v18h-5z" /> : <path d="M5 2l16 10L5 22z" />}
                </svg>
              </span>
            </button>
          </div>
          <i className="bolt left" aria-hidden="true" />
          <i className="bolt right" aria-hidden="true" />
        </div>
      </div>
    </figure>
  );
}

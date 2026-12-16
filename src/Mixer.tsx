import { Download, Pause, Play, RotateCcw } from "lucide-react";
import type { CSSProperties } from "react";
import { DisplayNumber } from "./DisplayNumber";
import { plannerOnly } from "./routes";
import {
  defaults,
  opening,
  payment,
  type Sequence,
  type Settings,
  scheduleCsv,
  type Transport,
  unit,
} from "./Schedule";
import "./mixer.css";

const format = (value: number) => value.toLocaleString("en-US");
const channels = [
  { id: "amount", title: "Weekly payment", name: "Weekly payment", ...payment },
  { id: "cap", title: "Spending cap", name: "Spending cap", min: 500, max: 4000, step: 100 },
  {
    id: "minimum",
    title: "Minimum balance",
    name: "Minimum before payment",
    min: 0,
    max: 2500,
    step: 100,
  },
] as const;

function Fader({
  channel,
  value,
  onSet,
}: {
  channel: (typeof channels)[number];
  value: number;
  onSet: (value: number) => void;
}) {
  const { id, title, name, min, max, step } = channel;
  return (
    <label className={`fader ${id}`}>
      <span className="track-label">{title}</span>
      <span className="fader-value">{format(value)}</span>
      <span className="scale">
        <span aria-hidden="true">{format(max)}</span>
        <span className="ruler">
          <span className="slider-cap" style={{ bottom: ((value - min) / (max - min)) * 100 + "%" }} />
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={value}
            aria-orientation="vertical"
            aria-label={name}
            aria-valuetext={format(value) + " " + unit}
            onChange={(event) => onSet(event.target.valueAsNumber)}
            onKeyDown={(e) => {
              if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
              e.preventDefault();
              onSet(Math.min(max, Math.max(min, value + (e.key === "ArrowRight" ? step : -step))));
            }}
          />
        </span>
        <span aria-hidden="true">{format(min)}</span>
      </span>
    </label>
  );
}

function Scope({ sequence, transport }: { sequence: Sequence; transport: Transport }) {
  const { timeline, total, balance, paid, reason } = sequence;
  const { week, choose } = transport;
  const focus = timeline[week - 1];
  return (
    <div className="scope">
      <div className="estimate" aria-live="polite" aria-atomic="true">
        <div className="scope-row">
          <span>{plannerOnly ? "Total planned" : "Total paid"}</span>
          <span>{paid} of 8 payments</span>
        </div>
        <div className="scope-row amounts">
          <strong>
            <span className="sr-only">{format(total)}</span>
            <DisplayNumber value={format(total)} /> {unit}
          </strong>
          <div className="remaining">
            Remaining balance{" "}
            <b>
              {format(balance)} {unit}
            </b>
          </div>
        </div>
        <span className="sr-only">{reason}</span>
      </div>
      <section className="bank-bars" aria-label="Closing balance each week">
        {timeline.map((item) => (
          <button
            type="button"
            key={item.week}
            aria-pressed={week === item.week}
            aria-label={`W${item.week}, ${item.sent} ${plannerOnly ? "planned" : "sent"}, balance ${item.balance} ${unit}`}
            onClick={() => choose(item.week)}
            data-paid={item.sent > 0}
          >
            <span
              className="vu"
              aria-hidden="true"
              style={{ "--level": (item.balance / opening) * 100 + "%" } as CSSProperties}
            />
            <span>W{item.week}</span>
          </button>
        ))}
      </section>
      <div className="scope-row scrub">
        <span>
          W{week} ·{" "}
          {focus.sent ? `${format(focus.sent)} ${plannerOnly ? "planned" : "paid"}` : "On hold"}
        </span>
        <span>Bal {format(focus.balance)}</span>
      </div>
      <p className="reason" aria-hidden="true">
        {reason}
      </p>
    </div>
  );
}

export function Mixer({
  settings,
  update,
  sequence,
  transport,
}: {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  sequence: Sequence;
  transport: Transport;
}) {
  return (
    <section className="wrap" id="simulator" aria-labelledby="mixer-name">
      <div className="desk">
        <i className="fastener tl" />
        <i className="fastener tr" />
        <i className="fastener bl" />
        <i className="fastener br" />
        <div className="rail">
          <img src="/mark.svg" alt="" />
          <h2 id="mixer-name">Schedule mixer</h2>
          <div className="louvres" aria-hidden="true" />
          <span className="model">MX–03</span>
        </div>
        <div className="channels">
          <div className="mix-head">
            Levels <span>{unit}</span>
          </div>
          <div className="strips">
            {channels.map((c) => (
              <Fader
                key={c.id}
                channel={c}
                value={settings[c.id]}
                onSet={(n) => update({ [c.id]: n })}
              />
            ))}
          </div>
        </div>
        <div className="monitor">
          <div className="mix-head">
            8-week preview{" "}
            <span>
              Start {format(opening)} {unit}
            </span>
          </div>
          <Scope sequence={sequence} transport={transport} />
          <div className="command-strip">
            <button
              type="button"
              className="keycap"
              onClick={() => {
                update(defaults);
              }}
            >
              <RotateCcw /> Reset
            </button>
            <a className="keycap" href={scheduleCsv(sequence)} download="relayloom-schedule.csv">
              <Download />
              Export CSV
            </a>
            <button
              type="button"
              className="keycap playkey"
              onClick={transport.toggle}
              aria-label={transport.playing ? "Pause preview" : "Play preview"}
            >
              {transport.playing ? <Pause /> : <Play />}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

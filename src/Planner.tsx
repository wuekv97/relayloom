import {
  ArrowUpLeft,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { DisplayNumber } from "./DisplayNumber";
import { type Draft, money, plan } from "./plan";
import { defaults, opening } from "./Schedule";
import "./planner.css";

function initial(): Draft {
  const values = new URLSearchParams(location.hash.slice(1));
  function dial(name: keyof typeof defaults, min: number, max: number, step: number) {
    const raw = values.get(name) ?? "";
    const n = Number(raw);
    return /^\d{1,4}$/.test(raw) && n >= min && n <= max && n % step === 0
      ? String(n)
      : String(defaults[name]);
  }
  const now = new Date();
  const start = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return {
    start,
    cadence: "weekly",
    count: "8",
    balance: String(opening),
    cap: dial("cap", 500, 4000, 100),
    minimum: dial("minimum", 0, 2500, 100),
    recipients: [{ address: "", amount: dial("amount", 25, 500, 25) }],
  };
}
const index = (i: number) => String(i + 1).padStart(2, "0");
const labelDate = (date: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(date + "T00:00:00Z"));

function save(data: string, extension: "csv" | "ics") {
  const mime = extension === "csv" ? "text/csv" : "text/calendar";
  const url = URL.createObjectURL(new Blob([data], { type: mime + ";charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "relayloom-schedule." + extension;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function Planner() {
  const [draft, setDraft] = useState(initial);
  const [selected, select] = useState(0);
  const result = useMemo(() => plan(draft), [draft]);
  const schedule = "error" in result ? null : result;
  const count = schedule?.steps.length ?? 0;
  const cursor = Math.min(selected, Math.max(0, count - 1));
  const current = schedule?.steps[cursor];
  const bank = Math.floor(cursor / 8) * 8;
  const nextId = useRef(1);
  const [ids, setIds] = useState([0]);
  const amountFields = {
    balance: "Opening balance",
    cap: "Spending cap",
    minimum: "Minimum before payment",
  };
  function edit(patch: Partial<Draft>) {
    setDraft((d) => ({ ...d, ...patch }));
  }
  function recipient(i: number, field: "address" | "amount", value: string) {
    edit({ recipients: draft.recipients.map((r, j) => (i === j ? { ...r, [field]: value } : r)) });
  }
  useEffect(() => {
    document.title = "Payment planner · Relayloom";
  }, []);
  return (
    <div className="planner">
      <header>
        <a className="pl-logo" href="/">
          <img src="/mark.svg" alt="" />
          Relayloom
        </a>
        <a href="/#simulator">
          <ArrowUpLeft size={17} /> Mixer
        </a>
      </header>
      <main>
        <div className="pl-intro">
          <h1>
            Payment planner<span>.</span>
          </h1>
          <p>Set dates, check your budget and export reminders. This planner never moves funds.</p>
        </div>
        <div className="pl-rack">
          <div className="pl-inputs">
            <section>
              <h2>Timing</h2>
              <div className="pl-time">
                <label>
                  First payment
                  <input
                    type="date"
                    value={draft.start}
                    onChange={(e) => edit({ start: e.target.value })}
                  />
                </label>
                <label>
                  Repeat
                  <select
                    value={draft.cadence}
                    onChange={(e) => edit({ cadence: e.target.value as Draft["cadence"] })}
                  >
                    <option value="weekly">Weekly</option>
                    <option value="fortnightly">Every 2 weeks</option>
                    <option value="monthly">Monthly</option>
                  </select>
                </label>
                <label>
                  Payments
                  <input
                    type="number"
                    min={1}
                    max={52}
                    value={draft.count}
                    onChange={(e) => {
                      select(0);
                      edit({ count: e.target.value });
                    }}
                  />
                </label>
              </div>
            </section>
            <section>
              <h2>
                Budget <small>USDC</small>
              </h2>
              <div className="pl-limits">
                {(["balance", "cap", "minimum"] as const).map((field) => (
                  <label key={field}>
                    {amountFields[field]}
                    <input
                      inputMode="decimal"
                      maxLength={16}
                      value={draft[field]}
                      onChange={(e) => edit({ [field]: e.target.value })}
                    />
                  </label>
                ))}
              </div>
            </section>
            <section>
              <h2>
                Recipients <small>{draft.recipients.length} / 16</small>
              </h2>
              <div className="pl-head">
                <span>Wallet address (optional)</span>
                <span>USDC per run</span>
              </div>
              {draft.recipients.map((r, i) => (
                <div className="pl-row" key={ids[i]}>
                  <span>{index(i)}</span>
                  <input
                    aria-label={"Address " + (i + 1)}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    placeholder="0x…"
                    maxLength={80}
                    value={r.address}
                    onChange={(e) => recipient(i, "address", e.target.value.trim())}
                  />
                  <input
                    aria-label={"Amount " + (i + 1)}
                    inputMode="decimal"
                    maxLength={16}
                    value={r.amount}
                    onChange={(e) => recipient(i, "amount", e.target.value)}
                  />
                  <button
                    type="button"
                    className="pl-remove"
                    aria-label={"Remove recipient " + (i + 1)}
                    disabled={ids.length === 1}
                    onClick={() => {
                      edit({ recipients: draft.recipients.filter((_, j) => i !== j) });
                      setIds(ids.filter((_, j) => i !== j));
                    }}
                  >
                    <X size={15} />
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="pl-add"
                disabled={draft.recipients.length >= 16}
                onClick={() => {
                  edit({ recipients: [...draft.recipients, { amount: "", address: "" }] });
                  setIds([...ids, nextId.current++]);
                }}
              >
                <Plus size={16} />
                Add recipient
              </button>
              <p>
                Addresses stay in this tab and appear only in the CSV you download. Leave them blank to
                plan by amount.
              </p>
            </section>
          </div>
          <section className="pl-device">
            <div className="pl-stamp">
              <img src="/mark.svg" alt="" />
              Relayloom
              <i />
              PL–16
            </div>
            <div className="pl-screen" aria-live="polite">
              <div className="pl-lcd-title">
                Total planned <span>USDC</span>
              </div>
              <div className="pl-readout">
                <DisplayNumber value={schedule ? money(schedule.total) : "---"} />
                <span className="pl-sr">{schedule ? money(schedule.total) : "Incomplete"}</span>
              </div>
              {schedule && current ? (
                <>
                  <div className="pl-progress">
                    {schedule.steps.slice(bank, bank + 8).map((s, i) => (
                      <i key={s.date} data-current={bank + i === cursor} data-skip={!!s.reason} />
                    ))}
                  </div>
                  <div className="pl-details">
                    <div>
                      <span>Run {index(cursor)}</span>
                      <b>{labelDate(current.date)}</b>
                    </div>
                    <div>
                      <span>{current.reason ? "On hold" : "Planned"}</span>
                      <b>{money(current.amount)}</b>
                    </div>
                    <div>
                      <span>Balance after</span>
                      <b>{money(current.balance)}</b>
                    </div>
                  </div>
                  <div className="pl-status">
                    {current.reason ||
                      (schedule.paid < count
                        ? "Stops before run " +
                          index(schedule.paid) +
                          ". " +
                          schedule.steps[schedule.paid].reason
                        : "The budget covers every payment.")}
                  </div>
                </>
              ) : (
                <p role="alert">{"error" in result ? result.error : "Enter a valid schedule."}</p>
              )}
            </div>
            <div className="pl-paging">
              <span>{schedule ? schedule.paid + " of " + count + " covered" : "Check inputs"}</span>
              <button
                type="button"
                disabled={bank === 0}
                aria-label="Previous eight runs"
                onClick={() => select(bank - 8)}
              >
                <ChevronLeft size={17} />
              </button>
              <button
                type="button"
                disabled={bank + 8 >= count}
                aria-label="Next eight runs"
                onClick={() => select(bank + 8)}
              >
                <ChevronRight size={17} />
              </button>
            </div>
            <div className="pl-keys">
              {Array.from({ length: 8 }, (_, i) => bank + i).map((i) => (
                <button
                  type="button"
                  key={i}
                  aria-pressed={cursor === i && i < count}
                  aria-label={i < count ? "Inspect run " + index(i) : "Empty slot"}
                  data-skip={!!schedule?.steps[i]?.reason}
                  disabled={i >= count}
                  onClick={() => select(i)}
                >
                  <i />
                  {i < count ? index(i) : "–"}
                </button>
              ))}
            </div>
            <div className="pl-controls">
              <button
                type="button"
                aria-label="Reset schedule"
                title="Reset schedule"
                onClick={() => {
                  setDraft(initial());
                  setIds([0]);
                  select(0);
                }}
              >
                <RotateCcw size={17} />
              </button>
              <button
                type="button"
                disabled={!schedule}
                onClick={() => schedule && save(schedule.csv, "csv")}
              >
                <Download size={17} />
                CSV
              </button>
              <button
                type="button"
                disabled={!schedule?.paid}
                onClick={() => schedule && save(schedule.ics, "ics")}
              >
                <CalendarDays size={17} />
                Calendar <small>.ics</small>
              </button>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

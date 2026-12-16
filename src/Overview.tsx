import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import type { Status } from "../engine/src/types";
import type { Money } from "./Actions";
import { cadence, description, type Rule, type Snapshot, timestamp, total, utcParts } from "./console";
import { DisplayNumber } from "./DisplayNumber";
import { decimal, short } from "./network";
import { liveTestnet, walletReadOnly } from "./routes";

const pad = (n: number | bigint) => String(n).padStart(2, "0");
export function duration(until: bigint) {
  if (until <= 0n) return "Due now";
  const days = until / 86400n;
  return (
    (days ? days + "d " : "") +
    [pad((until % 86400n) / 3600n), pad((until % 3600n) / 60n), pad(until % 60n)].join(":")
  );
}

const bankSize = 8;
function Bank({
  m,
  inspect,
  connected,
}: {
  m: Snapshot;
  inspect: (rule: Rule) => void;
  connected: boolean;
}) {
  const [id, select] = useState<Rule["id"]>();
  const index = Math.max(
    0,
    m.rules.findIndex((rule) => rule.id === id),
  );
  const start = index - (index % bankSize);
  const rule = m.rules[index];
  const page = m.rules.slice(start, start + bankSize);

  const scheduled = rule && ["Active", "Waiting"].includes(rule.status);
  const remaining = scheduled ? ((rule.p.limit - rule.spent) * 10000n) / rule.p.limit : 0n;
  const [date, time] = scheduled ? utcParts(rule.next, true) : [];
  const amount = rule ? total(rule.p) : 0n;
  return (
    <section className="bank">
      <div className="label">
        <h2>Rule bank</h2>
        {m.rules.length > bankSize ? (
          <div className="banks">
            <button
              className="text"
              aria-label="Previous rule bank"
              disabled={!start}
              onClick={() => select(m.rules[start - bankSize].id)}
            >
              <ChevronLeft />
            </button>
            {Math.floor(start / bankSize) + 1} / {Math.ceil(m.rules.length / bankSize)}
            <button
              className="text"
              aria-label="Next rule bank"
              disabled={start + bankSize >= m.rules.length}
              onClick={() => select(m.rules[start + bankSize].id)}
            >
              <ChevronRight />
            </button>
          </div>
        ) : (
          <span className="grille" />
        )}
      </div>
      {rule ? (
        <button
          className="display monitor"
          onClick={() => inspect(rule)}
          aria-live="polite"
          title="Inspect permission"
        >
          <span className="monitor-name">
            <span className="parameter">
              <span>CH {pad(index + 1)}</span> {rule.status}
            </span>
            <b>{description(rule.p)}</b>
            <small>
              {decimal(amount, 6, amount % 10000n ? 6 : 2)} dUSD
              <span className="timing"> · {cadence(rule.p.interval)}</span>
            </small>
          </span>
          <span className="monitor-time">
            <span className="parameter">Next slot · UTC</span>
            <b>{time ?? "—"}</b>
            <small>{date ?? short(rule.id)}</small>
          </span>
          <span className="monitor-budget">
            <span className="parameter">Budget left</span>
            <b>{scheduled ? decimal(remaining, 2) + "%" : "—"}</b>
            <span className="vfd">
              <span style={{ width: decimal(remaining, 2) + "%" }} />
            </span>
          </span>
          <ChevronRight />
        </button>
      ) : (
        <div className="display blank-display">
          {liveTestnet ? (
            <div className="live-bank">
              <span>{connected ? "Wallet" : "Operator wallet"} · test dUSD</span>
              <strong>{decimal(m.wallet, 6, m.wallet % 10000n ? 6 : 2)}</strong>
              <span>
                {!m.created
                  ? "No vault registered"
                  : !connected
                    ? "No registered rules"
                    : !m.wallet && !m.balance
                      ? "Mint test tokens to get started"
                      : !m.balance
                        ? "Deposit to fund your first rule"
                        : "Ready for your first automation"}
              </span>
            </div>
          ) : (
            "No permissions"
          )}
        </div>
      )}
      <div className="keys">
        {page.map((r, i) => (
          <button
            key={r.id}
            aria-label={"Channel " + pad(start + i + 1) + ", " + description(r.p) + ", " + r.status}
            title={description(r.p) + " · " + r.status + " · " + short(r.id)}
            aria-pressed={r.id === rule.id}
            className={"channel " + r.status.toLowerCase()}
            onClick={() => select(r.id)}
          >
            <i />
            {pad(start + i + 1)}
          </button>
        ))}
        {page.length < bankSize && (
          <div
            className="unused"
            aria-hidden="true"
            style={{ gridColumn: "span " + (bankSize - page.length) }}
          />
        )}
      </div>
    </section>
  );
}
export function Balance({
  m,
  open,
  inspect,
  connected,
}: {
  m: Snapshot;
  open: (action: Money) => void;
  inspect: (rule: Rule) => void;
  connected: boolean;
}) {
  const number = decimal(m.balance, 6, m.balance % 10000n ? 6 : 2);
  return (
    <div className="instrument">
      <span className="screw" aria-hidden="true" />
      <span className="screw" aria-hidden="true" />
      <span className="screw" aria-hidden="true" />
      <span className="screw" aria-hidden="true" />
      <section className="balance">
        <div className="label">
          <h2>
            {walletReadOnly
              ? "Example vault"
              : liveTestnet && !connected
                ? "Operator test vault"
                : "Vault balance"}
          </h2>
          <span className="currency">dUSD</span>
        </div>
        <div className="display amount">
          <strong>
            {number.length <= 15 ? (
              <>
                <span className="sr">{number} dUSD</span>
                <DisplayNumber value={number} />
              </>
            ) : (
              <span className="long-amount">{number}</span>
            )}
          </strong>
          <span className="owner">
            <span>{walletReadOnly ? "Read only" : connected ? "Vault owner" : "Read only"}</span>
            <span>{short(m.owner)}</span>
          </span>
        </div>
        <div className="funding">
          {liveTestnet && !connected ? (
            <button className="deposit" onClick={() => open("Create vault")}>
              Open your vault
            </button>
          ) : m.created ? (
            <>
              {liveTestnet && !m.wallet ? (
                <button className="deposit" onClick={() => open("Mint")}>
                  <ArrowDownLeft />
                  Mint dUSD
                </button>
              ) : (
                <button className="deposit" onClick={() => open("Deposit")}>
                  <ArrowDownLeft />
                  Deposit
                </button>
              )}
              <button disabled={liveTestnet && !m.balance} onClick={() => open("Withdraw")}>
                <ArrowUpRight />
                Withdraw
              </button>
            </>
          ) : (
            <button className="deposit" onClick={() => open("Create vault")}>
              Create vault
            </button>
          )}
        </div>
      </section>
      <Bank key={m.owner} m={m} inspect={inspect} connected={connected} />
    </div>
  );
}
export function Metrics({
  m,
  health,
  open,
  active,
  automations,
  execution,
  infra,
}: {
  m: Snapshot;
  health?: Status;
  open: (rule: Rule) => void;
  active: Rule[];
  automations: () => void;
  execution: () => void;
  infra: () => void;
}) {
  const next = active.toSorted((a, b) => (a.next === b.next ? 0 : a.next < b.next ? -1 : 1))[0];
  const final = health?.jobs.filter((j) => j.state === "finalized").length;
  return (
    <section className="metrics" aria-label="Activity">
      {(
        [
          ["Active rules", active.length, automations, "Open active permissions"],
          ["Network queue", health?.queued, infra, "View executor telemetry"],
          [
            walletReadOnly ? "Recorded finalizations" : "Recently finalized",
            final,
            execution,
            "Finalized among the latest 100 indexed jobs",
          ],
          [
            walletReadOnly ? "Next at capture" : "Next active slot",
            next ? duration(next.next - m.now) : undefined,
            () => next && open(next),
            next
              ? "Due " +
                timestamp(next.next, true) +
                (walletReadOnly ? " UTC at capture" : " UTC at the latest block")
              : "No active permissions",
          ],
        ] as const
      ).map(([label, value, go, title]) => (
        <button
          key={label}
          onClick={go}
          title={title}
          disabled={label === (walletReadOnly ? "Next at capture" : "Next active slot") && !next}
        >
          <span>
            {label}
            <ArrowUpRight />
          </span>
          <strong>{value ?? "—"}</strong>
        </button>
      ))}
    </section>
  );
}

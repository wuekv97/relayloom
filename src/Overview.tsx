import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  CircleCheck,
  Layers3,
  Timer,
  Vault,
  Workflow,
} from "lucide-react";
import type { Status } from "../engine/src/types";
import type { Money } from "./Actions";
import { type Rule, type Snapshot, timestamp } from "./console";
import { decimal, short } from "./network";

const pad = (n: bigint) => String(n).padStart(2, "0");
export function duration(until: bigint) {
  if (until <= 0n) return "Due now";
  const days = until / 86400n;
  return (
    (days ? days + "d " : "") +
    [pad((until % 86400n) / 3600n), pad((until % 3600n) / 60n), pad(until % 60n)].join(":")
  );
}
export function Balance({
  m,
  open,
  connected,
}: {
  m: Snapshot;
  open: (action: Money) => void;
  connected: boolean;
}) {
  const [whole, cents] = decimal(m.balance).split(".");
  return (
    <section className="balance" aria-label="Vault">
      <div className="weave" aria-hidden="true" />
      <div className="balance-copy">
        <span className="balance-label">
          <Vault />
          Vault balance
        </span>
        <strong>
          {whole}
          <span>.{cents}</span> <small>dUSD</small>
        </strong>
        <div className="actions">
          {m.created ? (
            <>
              <button className="deposit" onClick={() => open("Deposit")}>
                <ArrowDownLeft />
                Deposit
              </button>
              <button onClick={() => open("Withdraw")}>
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
      </div>
      <span className={connected ? "owner" : "owner readonly"}>
        <span>{connected ? "Vault owner" : "Read only"}</span> {short(m.owner)}
      </span>
    </section>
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
          [Workflow, "Active rules", active.length, automations, "Open active permissions"],
          [Layers3, "Network queue", health?.queued, infra, "View executor telemetry"],
          [
            CircleCheck,
            "Recently finalized",
            final,
            execution,
            "Finalized among the latest 100 indexed jobs",
          ],
          [
            Timer,
            "Next active slot",
            next ? duration(next.next - m.now) : undefined,
            () => next && open(next),
            next
              ? "Due " + timestamp(next.next, true) + " UTC at the latest block"
              : "No active permissions",
          ],
        ] as const
      ).map(([Icon, label, value, go, title]) => (
        <button key={label} onClick={go} title={title} disabled={label === "Next active slot" && !next}>
          <span>
            <Icon />
            {label}
            <ChevronRight />
          </span>
          <strong>{value ?? "—"}</strong>
        </button>
      ))}
    </section>
  );
}

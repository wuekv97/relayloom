import { ArrowUpRight, RefreshCw, Wallet } from "lucide-react";
import type { Status } from "../engine/src/types";
import type { Source } from "./console";
import { DisplayNumber } from "./DisplayNumber";
import { gasToken, homePath, liveTestnet } from "./routes";

// A matching executor address alone does not mean the operator has agreed
// to sponsor this owner. An older or unavailable status service is unknown.
export function sponsorship(status?: Status) {
  if (!status || !("sponsored" in status)) return undefined;
  if (status.sponsored === false) return false;
  return status.sponsored === true && status.workers > 0 ? true : undefined;
}

export function ExecutionSupport({
  eligible,
  open,
  existing,
}: {
  eligible?: boolean;
  open?: boolean;
  existing?: boolean;
}) {
  return (
    <div role="status" className={"support" + (eligible ? " supported" : "")}>
      <strong>
        <i />
        {eligible
          ? "Eligible for execution gas"
          : eligible === false
            ? "This wallet isn’t sponsored"
            : "Sponsorship unconfirmed"}
      </strong>
      <p>
        {open
          ? "Anyone can submit a due payment and pay gas. " +
            (eligible
              ? "Operator timing is not guaranteed."
              : liveTestnet
                ? "Open the rule and select Run payment when due."
                : "Arrange execution yourself.")
          : eligible
            ? "The operator can cover payment runs. " +
              (existing ? "Timing is not guaranteed." : "You pay " + gasToken + " to activate the rule.")
            : existing
              ? "Only the designated executor can run this rule. Payments may remain pending."
              : liveTestnet
                ? "Choose Permissionless to submit due payments with your own gas."
                : "Choose permissionless execution to arrange your own payment runs."}
      </p>
    </div>
  );
}

export function Entry({
  pilot,
  connect,
  interruption,
}: {
  pilot?: Source;
  connect?: () => void;
  interruption?: string;
}) {
  return (
    <main className="entry">
      <section className="instrument">
        <span className="screw" aria-hidden="true" />
        <span className="screw" aria-hidden="true" />
        <span className="screw" aria-hidden="true" />
        <span className="screw" aria-hidden="true" />
        <div className="row">
          <a className="brand" href={homePath}>
            <img src="/mark.svg" alt="" />
            Relayloom
          </a>
          <span className="grille" />
        </div>
        <div className="display">
          <span>{pilot ? pilot.net.chain.name : "Payment sequencer"}</span>
          <DisplayNumber value={pilot ? String(pilot.d.chainId) : "----"} />
          {pilot && <span className="sr">Chain ID {pilot.d.chainId}</span>}
        </div>
        <h1>{pilot ? "Open your test vault" : "Console offline"}</h1>
        <p>
          {pilot
            ? "Connect to check execution sponsorship. This pilot uses test ETH for gas and dUSD with no monetary value."
            : "No test network configuration is available. You can still try a payment schedule in the mixer without a wallet."}
        </p>
        {interruption && <p role="alert">{interruption}</p>}
        <div className="actions">
          {pilot && (
            <button className="cta" onClick={connect}>
              <Wallet />
              Connect wallet
            </button>
          )}
          <a href={homePath + "#simulator"} className={pilot ? "text" : "cta"}>
            Try the mixer <ArrowUpRight />
          </a>
          {!pilot && (
            <button className="text" onClick={() => location.reload()}>
              <RefreshCw />
              Retry
            </button>
          )}
        </div>
      </section>
    </main>
  );
}

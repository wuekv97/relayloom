import "@fontsource-variable/ibm-plex-sans";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "./style.css";
import { loomAbi } from "@relayloom/sdk";
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  CalendarClock,
  ChevronRight,
  CircleCheck,
  CodeXml,
  GitFork,
  Layers,
  LayoutDashboard,
  ListFilter,
  Plus,
  Radio,
  RefreshCw,
  Repeat2,
  Server,
  ShieldCheck,
  Wallet,
  Workflow,
  Zap,
} from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { encodeFunctionData, zeroAddress } from "viem";
import type { Job } from "../engine/src/types";
import { Composer, type Money, Scope, Transfer } from "./Actions";
import { cadence, description, type Rule, type Source, source, timestamp, total } from "./console";
import { decimal, Modal, message, short, useData, useWallet } from "./network";

const nav = {
  Overview: LayoutDashboard,
  Automations: Workflow,
  Vault: Wallet,
  Executions: Activity,
  Infrastructure: Server,
  Developers: CodeXml,
};
type Page = keyof typeof nav;
type View = "Wallet" | "New automation" | Money | Rule | Job;
const badge = (status: string) => (
  <span className={"state " + status.toLowerCase()}>
    <i />
    {status}
  </span>
);
function Kind({ rule: r }: { rule: Rule }) {
  const Icon =
    r.p.recipients.length > 1 ? GitFork : r.p.minBalance ? Zap : r.p.interval ? Repeat2 : CalendarClock;
  return (
    <span className="kind">
      <span className="tile">
        <Icon />
      </span>
      <span>
        {description(r.p)}
        <small>{short(r.id)}</small>
      </span>
    </span>
  );
}
function App({ s }: { s: Source }) {
  const [page, setPage] = useState<Page>("Overview");
  const [modal, setModal] = useState<View>();
  const [filter, setFilter] = useState("All states");
  const [query, setQuery] = useState("");
  const [revision, setRevision] = useState(0);
  const w = useWallet(s.net, () => setRevision((x) => x + 1));
  const owner = w.address ?? (s.net.demo ? s.d.owner : zeroAddress);
  const { data: m, refresh, failure } = useData(() => s.load(owner), owner, 4200, revision);
  const telemetry = useData(() => s.observe(owner), owner, 2800);
  const health = telemetry.failure ? undefined : telemetry.data;
  const jobs = health?.jobs ?? [];
  const final = jobs.filter((j) => j.state === "finalized");
  const active = m?.rules.filter((r) => r.status === "Active") ?? [];
  const overview = page === "Overview";
  const rules =
    m?.rules.filter((r) =>
      overview
        ? r.status === "Active" || r.status === "Waiting"
        : (filter === "All states" || r.status === filter) &&
          (description(r.p) + r.id + r.p.recipients.join(""))
            .toLowerCase()
            .includes(query.toLowerCase()),
    ) ?? [];
  function go(p: Page) {
    setPage(p);
    setFilter("All states");
    setQuery("");
    window.scrollTo(0, 0);
  }
  function open(view: View) {
    w.clear();
    setModal(typeof view === "string" && !w.address ? "Wallet" : view);
  }
  const detail =
    typeof modal === "object" && "p" in modal
      ? (m?.rules.find((r) => r.id === modal.id) ?? modal)
      : undefined;
  const job =
    typeof modal === "object" && "slot" in modal
      ? (jobs.find((j) => j.id === modal.id && j.slot === modal.slot) ?? modal)
      : undefined;
  const explorer = s.net.chain.blockExplorers?.default.url;
  const transaction = (j: Job) => (
    <button className="job" key={j.id + j.slot} onClick={() => open(j)}>
      <span>
        <b>{short(j.id)}</b>
        <small>{timestamp(j.slot)} UTC</small>
      </span>
      <span>{j.hash ? short(j.hash) : "Awaiting submission"}</span>
      <span>
        {j.hash && !j.attempts ? "External" : j.attempts + (j.attempts === 1 ? " attempt" : " attempts")}
      </span>
      {badge(j.state)}
      <ChevronRight />
    </button>
  );
  const connected = !!w.address;
  return (
    <div className="shell">
      <aside>
        <button className="brand" onClick={() => go("Overview")}>
          <img alt="" src="/mark.svg" />
          Relayloom
        </button>
        <nav aria-label="Workspace">
          {(Object.keys(nav) as Page[]).map((name) => {
            const Icon = nav[name];
            return (
              <button
                key={name}
                onClick={() => go(name)}
                aria-current={page === name ? "page" : undefined}
              >
                <Icon />
                {name}
              </button>
            );
          })}
        </nav>
        <div className="railfoot">
          <button onClick={() => go("Infrastructure")}>
            <Radio />{" "}
            {health?.workers
              ? health.workers + (health.workers === 1 ? " worker online" : " workers online")
              : "Check workers"}
          </button>
          <small>CHAIN ID · {s.d.chainId}</small>
        </div>
      </aside>
      <div className="body">
        <header className="bar">
          <span className="crumb">
            <Boxes />
            Workspace <ChevronRight />
            {page}
          </span>
          <div className="actions">
            <span className="chain">
              <i />
              {s.net.demo ? "Anvil · Local demo" : s.net.chain.name}
            </span>
            <button onClick={() => open("Wallet")}>
              <Wallet />
              {w.address ? short(w.address) : "Connect wallet"}
            </button>
          </div>
        </header>
        <main>
          <div className="row title">
            <div>
              <h1>{page}</h1>
              <p>
                {overview
                  ? "Execution activity and permission limits"
                  : page === "Executions"
                    ? "Latest 100 indexed jobs · Times in UTC"
                    : page === "Automations"
                      ? "Signed permissions on " + s.net.chain.name
                      : page === "Vault"
                        ? "Owner-managed test token balance"
                        : page === "Infrastructure"
                          ? "Worker and provider telemetry"
                          : "Contract and API reference"}
              </p>
            </div>
            <button
              className="cta"
              onClick={() => open(m && !m.created ? "Create vault" : "New automation")}
            >
              <Plus />
              {m && !m.created ? "Create vault" : "New automation"}
            </button>
          </div>
          {failure && (
            <p role="alert">
              Contract read failed. {failure} <button onClick={refresh}>Retry</button>
            </p>
          )}
          {telemetry.failure && (
            <p role="alert">
              Engine unavailable. Execution status is unknown.{" "}
              <button onClick={telemetry.refresh}>Retry</button>
            </p>
          )}
          {!m && !failure && <p role="status">Reading vault and permissions…</p>}
          {m && (
            <>
              {overview && (
                <>
                  <section className="summary">
                    {(
                      [
                        [Workflow, "Active rules", active.length],
                        [Layers, "Network queue", health?.queued],
                        [CircleCheck, "Recent finalized", health ? final.length : undefined],
                        [Wallet, "Vault balance", decimal(m.balance)],
                      ] as const
                    ).map(([Icon, k, v]) => (
                      <div key={k}>
                        <span>
                          <Icon />
                          {k}
                        </span>
                        <strong>
                          {v ?? "—"}
                          {k === "Vault balance" && <small> dUSD</small>}
                        </strong>
                      </div>
                    ))}
                  </section>
                  <div className="row section">
                    <h2>Automation queue</h2>
                    <button className="text" onClick={() => go("Automations")}>
                      All automations <ArrowUpRight />
                    </button>
                  </div>
                </>
              )}
              {page === "Automations" && (
                <div className="row filter">
                  <input
                    type="search"
                    aria-label="Search permissions"
                    placeholder="Find by type, recipient or ID"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  <label>
                    <ListFilter />
                    <select
                      aria-label="Filter states"
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                    >
                      {["All states", "Active", "Waiting", "Complete", "Revoked", "Expired"].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
              {(overview || page === "Automations") && (
                <section className="table">
                  <div className="rule head">
                    <span>Automation</span>
                    <span>Schedule</span>
                    <span>Spent / limit · dUSD</span>
                    <span>Next slot · UTC</span>
                    <span>Status</span>
                  </div>
                  {rules.map((r) => (
                    <button key={r.id} className="rule" onClick={() => open(r)}>
                      <Kind rule={r} />
                      <span>
                        {cadence(r.p.interval)}
                        <small>{decimal(total(r.p))} dUSD</small>
                      </span>
                      <span className="spend">
                        {decimal(r.spent)} <em>/ {decimal(r.p.limit)}</em>
                        <span className="track">
                          <span style={{ width: decimal((r.spent * 10000n) / r.p.limit, 2) + "%" }} />
                        </span>
                      </span>
                      <span className="next">
                        {["Active", "Waiting"].includes(r.status) ? timestamp(r.next) : "—"}
                      </span>
                      {badge(r.status)}
                      <ChevronRight />
                    </button>
                  ))}
                  {!rules.length && (
                    <p className="empty">
                      No matching permissions.{" "}
                      {connected
                        ? "Create a rule or clear your filters."
                        : "Connect to inspect your vault."}
                    </p>
                  )}
                </section>
              )}
              {(overview || page === "Executions") && (
                <>
                  <div className="row section">
                    <h2>{overview ? "Recent executions" : "Job history"}</h2>
                    {overview && (
                      <button className="text" onClick={() => go("Executions")}>
                        Execution explorer <ArrowUpRight />
                      </button>
                    )}
                  </div>
                  <section className="table">
                    <div className="job head">
                      <span>Rule · slot</span>
                      <span>Transaction</span>
                      <span>Worker attempts</span>
                      <span>State</span>
                    </div>
                    {(overview ? jobs.filter((j) => j.hash || j.error).slice(0, 4) : jobs).map(
                      transaction,
                    )}
                    {(!jobs.length || (overview && !jobs.some((j) => j.hash || j.error))) && (
                      <p className="empty">
                        {health ? "No matching jobs." : "Waiting for the indexer."}
                      </p>
                    )}
                  </section>
                </>
              )}
              {page === "Vault" && (
                <section className="box">
                  <h2>Available balance</h2>
                  <strong>
                    {decimal(m.balance)} <small>dUSD</small>
                  </strong>
                  <p>
                    These are test tokens. Funds are shared across your permissions and are never
                    reserved for future transfers.
                  </p>
                  <dl>
                    <div>
                      <dt>Vault owner</dt>
                      <dd className="hash">{owner}</dd>
                    </div>
                    <div>
                      <dt>Wallet balance</dt>
                      <dd>{decimal(m.wallet)} dUSD</dd>
                    </div>
                    <div>
                      <dt>Active permissions</dt>
                      <dd>{active.length}</dd>
                    </div>
                  </dl>
                  <div className="actions">
                    {m.created ? (
                      <>
                        <button className="cta" onClick={() => open("Deposit")}>
                          <ArrowDownLeft />
                          Deposit
                        </button>
                        <button onClick={() => open("Withdraw")}>
                          <ArrowUpRight />
                          Withdraw
                        </button>
                      </>
                    ) : (
                      <button onClick={() => open("Create vault")}>Create vault</button>
                    )}
                    <button onClick={() => open("Mint")}>Mint test tokens</button>
                  </div>
                </section>
              )}
              {page === "Infrastructure" && (
                <section className="box">
                  <h2>Execution service</h2>
                  <p>
                    Scheduling is operator-run. Only permissionless grants are open to other executors.
                  </p>
                  <dl>
                    {[
                      ["Worker instances", health?.workers],
                      ["Executor", s.d.executor],
                      ["Chain head", String(m.blockNumber)],
                      ["Indexed head", health?.head],
                      ["Queued", health?.queued],
                      ["Submitted", health?.pending],
                      ["Dead letters", health?.dead],
                      ["Retries", health?.retries],
                      ["Mean preparation · ms", health?.latencyMs],
                      ...(health?.providers.map((p) => [
                        p.name,
                        p.ok ? p.latencyMs + " ms" : "Offline",
                      ]) ?? []),
                    ].map(([k, v]) => (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd className="hash">{v ?? "Unknown"}</dd>
                      </div>
                    ))}
                  </dl>
                  <button onClick={telemetry.refresh}>
                    <RefreshCw />
                    Refresh
                  </button>
                </section>
              )}
              {page === "Developers" && (
                <section className="box">
                  <h2>Deployment</h2>
                  <dl>
                    {Object.entries({
                      Network: s.net.chain.name,
                      Chain: s.d.chainId,
                      Loom: s.d.loom,
                      Token: s.d.token,
                      Executor: s.d.executor,
                      "First block": s.d.fromBlock,
                    }).map(([k, v]) => (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd className="hash">{v}</dd>
                      </div>
                    ))}
                  </dl>
                  <h2>SDK · read a vault</h2>
                  <pre>
                    {'import { loomAbi } from "@relayloom/sdk"\n\nawait client.readContract({\n  address: "' +
                      s.d.loom +
                      '",\n  abi: loomAbi,\n  functionName: "vaults",\n  args: ["' +
                      owner +
                      '"]\n})'}
                  </pre>
                  <h2>Read-only HTTP API</h2>
                  <p>
                    <a href={s.api + "/v1/status?owner=" + owner}>GET /v1/status?owner=address</a> · Job
                    history and service health
                  </p>
                  <p>
                    <a href={s.api + "/health"}>GET /health</a> · Worker readiness
                  </p>
                  <p>
                    <a href={s.api + "/metrics"}>GET /metrics</a> · Prometheus metrics
                  </p>
                </section>
              )}
              <footer>
                Block {String(m.blockNumber)} · {connected ? "Connected" : "Read only"} · {short(owner)}{" "}
                · Test tokens
              </footer>
            </>
          )}
        </main>
      </div>
      {modal && (
        <Modal
          title={typeof modal === "string" ? modal : detail ? "Permission details" : "Execution details"}
          close={() => setModal(undefined)}
          busy={!!w.pending}
        >
          {modal === "Wallet" ? (
            connected ? (
              <>
                <p className="hash">{owner}</p>
                <button
                  className="full"
                  onClick={() => {
                    w.disconnect();
                    setModal(undefined);
                  }}
                >
                  Disconnect
                </button>
              </>
            ) : (
              <>
                <p>
                  {s.net.demo
                    ? "Use the seeded Anvil account to sign local transactions with test tokens."
                    : "Connect a browser wallet on " + s.net.chain.name + "."}
                </p>
                {s.net.demo && (
                  <button
                    className="cta full"
                    onClick={async () => {
                      if (await w.connect(false)) setModal(undefined);
                    }}
                  >
                    Use demo wallet
                  </button>
                )}
                <button
                  className="full"
                  onClick={async () => {
                    if (await w.connect(true)) setModal(undefined);
                  }}
                >
                  Browser wallet
                </button>
              </>
            )
          ) : typeof modal === "string" ? (
            m &&
            (modal === "New automation" ? (
              <Composer key={owner} s={s} m={m} w={w} />
            ) : (
              <Transfer action={modal} s={s} m={m} w={w} />
            ))
          ) : detail ? (
            <>
              <div className="row">
                <Kind rule={detail} />
                {badge(detail.status)}
              </div>
              <Scope p={detail.p} />
              <p className="hash">{detail.id}</p>
              <p>
                Spent {decimal(detail.spent)} of {decimal(detail.p.limit)} dUSD.{" "}
                {detail.managed ? "" : "External executor required."}
              </p>
              {detail.status === "Waiting" && (
                <p>Vault balance is below the transfer amount or minimum balance.</p>
              )}
              {["Active", "Waiting"].includes(detail.status) && (
                <button
                  className="danger full"
                  disabled={!!w.pending || !!w.notice}
                  onClick={() =>
                    connected
                      ? w.run(() =>
                          w.send(
                            s.d.loom,
                            encodeFunctionData({
                              abi: loomAbi,
                              functionName: "revoke",
                              args: [detail.id],
                            }),
                            "revocation",
                          ),
                        )
                      : open("Wallet")
                  }
                >
                  <ShieldCheck />
                  {connected ? "Revoke permanently" : "Connect to revoke"}
                </button>
              )}
              <h3>Execution history</h3>
              {jobs.filter((j) => j.id === detail.id).map(transaction)}
            </>
          ) : (
            job && (
              <>
                {badge(job.state)}
                <p className="hash">ID · {job.id}</p>
                {job.hash && (
                  <p className="hash">
                    {explorer ? <a href={explorer + "/tx/" + job.hash}>{job.hash}</a> : job.hash}
                  </p>
                )}
                <dl>
                  {[
                    ["Slot · UTC", timestamp(job.slot)],
                    ["Attempts", job.attempts],
                    ["Gas used", job.gasUsed],
                    ["Confirmations", job.confirmations],
                    ["Network", s.net.chain.name],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v ?? "—"}</dd>
                    </div>
                  ))}
                </dl>
                {job.error && <p role="alert">{job.error}</p>}
                <h3>State transitions</h3>
                {job.history.map((h) => (
                  <div key={h.at + h.state} className="step">
                    <b>{h.state}</b> · {new Date(h.at).toISOString()}
                    <p>{h.detail}</p>
                  </div>
                ))}
              </>
            )
          )}
          {w.status}
        </Modal>
      )}
    </div>
  );
}
const root = createRoot(document.getElementById("root")!);
fetch("/deployment.json", { cache: "no-store" })
  .then((r) => r.json())
  .then((d) => root.render(<App s={source(d)} />))
  .catch((e) =>
    root.render(<main>Deployment unavailable. Run the deployment script and reload. {message(e)}</main>),
  );

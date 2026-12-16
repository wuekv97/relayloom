import "./style.css";
import { loomAbi } from "@relayloom/sdk";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  CalendarClock,
  ChevronRight,
  GitFork,
  ListFilter,
  Plus,
  Repeat2,
  Search,
  ShieldCheck,
  Wallet,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { Root } from "react-dom/client";
import { encodeFunctionData, zeroAddress } from "viem";
import type { Job } from "../engine/src/types";
import { Composer, type Money, Scope, Transfer } from "./Actions";
import { ConsoleNav, type Page } from "./ConsoleNav";
import { cadence, description, type Rule, type Source, source, timestamp, total } from "./console";
import { NetworkStrip, SubmitRun } from "./LiveTestnet";
import { decimal, Modal, short, useData, usePolling, useWallet } from "./network";
import { Balance, Metrics } from "./Overview";
import { Entry, ExecutionSupport, sponsorship } from "./Pilot";
import { liveTestnet, walletReadOnly } from "./routes";
import { Developers, Infra, VaultDetails } from "./Tools";
import { Fingerprint, SignerLine, WalletPanel } from "./Wallet";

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
      <span
        className={
          "tile tile-" +
          (r.p.recipients.length > 1
            ? "batch"
            : r.p.minBalance
              ? "conditional"
              : r.p.interval
                ? "recurring"
                : "once")
        }
      >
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
  useEffect(() => {
    document.title = page + " · Relayloom";
  }, [page]);
  const [modal, setModal] = useState<View | undefined>(() =>
    (walletReadOnly || liveTestnet) && location.hash === "#connect" ? "Wallet" : undefined,
  );
  useEffect(() => {
    if ((walletReadOnly || liveTestnet) && location.hash === "#connect")
      history.replaceState(null, "", location.pathname + location.search);
  }, []);
  const [filter, setFilter] = useState("All states");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"ascending" | "descending">("ascending");
  const [revision, setRevision] = useState(0);
  const w = useWallet(
    s.net,
    () => setRevision((x) => x + 1),
    () => setModal((current) => (walletReadOnly ? current : current ? "Wallet" : undefined)),
  );
  const connected = !!w.address;
  const poll = usePolling(s.net.demo, liveTestnet || connected);
  const owner = walletReadOnly
    ? s.d.owner
    : (w.address ?? (s.net.demo || liveTestnet ? s.d.owner : zeroAddress));
  const {
    data: m,
    refresh,
    failure,
  } = useData(
    () => s.load(owner),
    owner,
    walletReadOnly ? "once" : poll(4200, liveTestnet ? 12000 : 15000),
    revision,
  );
  const telemetry = useData(
    () => s.observe(owner),
    owner,
    walletReadOnly ? "once" : poll(2800, 10000),
    revision,
  );
  const health = telemetry.failure ? undefined : telemetry.data;
  const eligible = sponsorship(health);
  const jobs = health?.jobs ?? [];

  const active = m?.rules.filter((r) => r.status === "Active") ?? [];
  const overview = page === "Overview";
  const displayJobs = overview
    ? jobs.filter((j) => j.hash || j.error).slice(0, 4)
    : jobs.filter(
        (j) =>
          (filter === "All states" || filter === j.state) &&
          [j.hash, j.id, j.state, j.error].join(" ").toLowerCase().includes(query.toLowerCase()),
      );
  const rules =
    m?.rules.filter((r) =>
      overview
        ? r.status === "Active" || r.status === "Waiting"
        : (filter === "All states" || r.status === filter) &&
          (description(r.p) + r.id + r.p.recipients.join(""))
            .toLowerCase()
            .includes(query.toLowerCase()),
    ) ?? [];
  if (overview)
    rules.sort((a, b) =>
      a.next === b.next ? 0 : (a.next < b.next ? -1 : 1) * (sort === "ascending" ? 1 : -1),
    );
  function go(p: Page) {
    setPage(p);
    setFilter("All states");
    setQuery("");
    window.scrollTo(0, 0);
  }
  function open(view: View) {
    w.clear();
    setModal(!walletReadOnly && typeof view === "string" && !w.address ? "Wallet" : view);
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
  const wallet = (
    <>
      {w.interruption && <p role="alert">{w.interruption}</p>}
      <WalletPanel
        s={s}
        w={w}
        m={failure ? undefined : m}
        gasInterval={poll(6000, 20000)}
        explore={() => {
          w.clear();
          setModal(undefined);
          go("Overview");
        }}
        close={() => setModal(undefined)}
      />
    </>
  );
  if (!walletReadOnly && !liveTestnet && !connected && !s.net.demo)
    return (
      <>
        <Entry
          pilot={s}
          connect={() => open("Wallet")}
          interruption={modal ? undefined : w.interruption}
        />
        {modal === "Wallet" && (
          <Modal title="Connect wallet" close={() => setModal(undefined)}>
            {wallet}
            {w.status}
          </Modal>
        )}
      </>
    );
  return (
    <div className="shell">
      <ConsoleNav page={page} go={go} open={open} m={m} disabled={!!modal}>
        <div className="actions">
          <button
            className={"chain" + (walletReadOnly ? " captured" : failure ? " offline" : "")}
            onClick={() => go("Infrastructure")}
            title={
              walletReadOnly
                ? "Inspect recorded infrastructure"
                : "Network details · chain " + s.d.chainId
            }
          >
            <i />
            {walletReadOnly ? "Read only" : s.net.chain.name}
          </button>
          <button className="wallet" title={w.providerName} onClick={() => open("Wallet")}>
            {w.address ? <Fingerprint address={w.address} /> : <Wallet />}
            {w.address ? short(w.address) : "Connect wallet"}
          </button>
        </div>
      </ConsoleNav>
      <main>
        <h1 className="sr">{page}</h1>
        {liveTestnet && (
          <NetworkStrip
            key={w.address ?? "public"}
            s={s}
            w={w}
            m={m}
            interval={poll(6000, 20000)}
            revision={revision}
            refresh={() => {
              refresh();
              telemetry.refresh();
            }}
          />
        )}
        {w.interruption && !modal && (
          <p role="alert">
            {w.interruption} <button onClick={() => open("Wallet")}>Reconnect</button>
          </p>
        )}
        {!overview && (
          <div className="row title">
            <div>
              <h2>
                {page === "Executions"
                  ? "Execution history"
                  : page === "Automations"
                    ? "Signed permissions"
                    : page === "Vault"
                      ? "Token management"
                      : page === "Infrastructure"
                        ? "Operator telemetry"
                        : "Developer resources"}
              </h2>
              {walletReadOnly && m ? (
                <p>Example vault · Recorded {timestamp(m.now, true)} UTC</p>
              ) : (
                page === "Executions" && <p>Latest 100 indexed jobs · UTC</p>
              )}
            </div>
            <button
              className="cta"
              onClick={() => open(m && !m.created ? "Create vault" : "New automation")}
            >
              <Plus />
              {m && !m.created ? "Create vault" : "New automation"}
            </button>
          </div>
        )}
        {failure && (
          <p role="alert">
            {liveTestnet && m ? "Showing the last successful block. " : ""}Contract read failed.{" "}
            {failure} <button onClick={refresh}>Retry</button>
          </p>
        )}
        {telemetry.failure && (
          <p role="alert">
            {liveTestnet
              ? "Execution history is unavailable. You can still submit a due permissionless payment."
              : "Engine unavailable. Execution status is unknown."}{" "}
            <button onClick={telemetry.refresh}>Retry</button>
          </p>
        )}
        {!m && !failure && (
          <p role="status" className="loading">
            Reading vault and permissions…
          </p>
        )}
        {m && (
          <>
            {!walletReadOnly &&
              !s.net.demo &&
              connected &&
              (overview || page === "Vault") &&
              eligible !== true && <ExecutionSupport eligible={eligible} />}
            {(overview || page === "Vault") && (
              <Balance m={m} open={open} inspect={open} connected={connected} />
            )}
            {overview && (
              <>
                <Metrics
                  m={m}
                  health={health}
                  open={open}
                  active={active}
                  automations={() => {
                    go("Automations");
                    setFilter("Active");
                  }}
                  execution={() => {
                    go("Executions");
                    setFilter("finalized");
                  }}
                  infra={() => go("Infrastructure")}
                />
                <div className="row section queue">
                  <h2>
                    Automation queue <span>{rules.length}</span>
                  </h2>
                  <div className="actions">
                    <button className="text" onClick={() => go("Automations")}>
                      View all <ArrowUpRight />
                    </button>
                    <button
                      className="cta"
                      onClick={() => open(m.created ? "New automation" : "Create vault")}
                    >
                      <Plus />
                      {m.created ? "New automation" : "Create vault"}
                    </button>
                  </div>
                </div>
              </>
            )}
            {(page === "Automations" || page === "Executions") && (
              <div className="row filter">
                <div className="command">
                  <Search />
                  <input
                    type="search"
                    aria-label={page === "Automations" ? "Search permissions" : "Search executions"}
                    placeholder={
                      page === "Automations"
                        ? "Type, recipient or rule ID"
                        : "Transaction, rule ID or error"
                    }
                    value={query}
                    onChange={(e) => setQuery(e.currentTarget.value)}
                  />
                </div>
                <label>
                  <ListFilter />
                  <select
                    aria-label="Filter states"
                    value={filter}
                    onChange={(e) => setFilter(e.currentTarget.value)}
                  >
                    {(page === "Automations"
                      ? ["All states", "Active", "Waiting", "Complete", "Revoked", "Expired"]
                      : Array.from(new Set(["All states", "finalized", ...jobs.map((j) => j.state)]))
                    ).map((v) => (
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
                  {overview ? (
                    <button
                      className="sort"
                      aria-label={"Next slot · UTC sorted " + sort}
                      onClick={() => setSort(sort === "ascending" ? "descending" : "ascending")}
                    >
                      Next slot · UTC {sort === "ascending" ? <ArrowDown /> : <ArrowUp />}
                    </button>
                  ) : (
                    <span>Next slot · UTC</span>
                  )}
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
                {overview && (
                  <div className="row section">
                    <h2>Recent executions</h2>
                    <button className="text" onClick={() => go("Executions")}>
                      Execution explorer <ArrowUpRight />
                    </button>
                  </div>
                )}
                <section className="table">
                  <div className="job head">
                    <span>Rule · slot</span>
                    <span>Transaction</span>
                    <span>Worker attempts</span>
                    <span>State</span>
                  </div>
                  {displayJobs.map(transaction)}
                  {!displayJobs.length && (
                    <p className="empty">{health ? "No matching jobs." : "Waiting for the indexer."}</p>
                  )}
                </section>
              </>
            )}
            {page === "Vault" && (
              <VaultDetails m={m} mint={() => open("Mint")} inspect={() => go("Automations")} />
            )}
            {page === "Infrastructure" && (
              <Infra
                m={m}
                s={s}
                health={health}
                refresh={() => {
                  refresh();
                  telemetry.refresh();
                }}
              />
            )}
            {page === "Developers" && <Developers m={m} s={s} />}
            <footer>
              {walletReadOnly ? (
                <>
                  <span>
                    Example vault · {s.net.chain.name} block {String(m.blockNumber)} ·{" "}
                    {timestamp(m.now, true)} UTC
                  </span>
                  <button className="text" onClick={() => go("Infrastructure")}>
                    Recorded telemetry <ArrowUpRight />
                  </button>
                </>
              ) : (
                <>
                  <span>
                    {s.net.chain.name} · Block {String(m.blockNumber)} ·{" "}
                    {connected ? "Connected" : "Read only"} · {short(owner)}
                  </span>
                  <button className="text" onClick={() => go("Infrastructure")}>
                    <i className={health?.workers ? "" : "offline"} />
                    {health
                      ? health.workers + " " + (health.workers === 1 ? "worker" : "workers") + " online"
                      : "Check workers"}
                  </button>
                </>
              )}
            </footer>
          </>
        )}
      </main>
      {modal && (
        <Modal
          title={
            modal === "Wallet"
              ? connected
                ? "Connected wallet"
                : "Connect wallet"
              : typeof modal === "string"
                ? modal
                : detail
                  ? "Permission details"
                  : "Execution details"
          }
          close={() => setModal(undefined)}
          busy={!!w.pending}
        >
          {modal === "Wallet" ? (
            wallet
          ) : typeof modal === "string" ? (
            m &&
            (modal === "New automation" ? (
              <Composer
                key={owner}
                s={s}
                m={m}
                w={w}
                eligible={eligible}
                close={() => setModal(undefined)}
              />
            ) : (
              <Transfer action={modal} s={s} m={m} w={w} close={() => setModal(undefined)} />
            ))
          ) : detail ? (
            <>
              <div className="row">
                <Kind rule={detail} />
                {badge(detail.status)}
              </div>
              {walletReadOnly && <p className="preview-notice">Example vault · Recorded permission</p>}
              <Scope p={detail.p} />
              <p className="hash">{detail.id}</p>
              <p>
                Spent {decimal(detail.spent)} of {decimal(detail.p.limit)} dUSD.
              </p>
              {detail.p.executor !== zeroAddress &&
              detail.p.executor.toLowerCase() !== s.d.executor.toLowerCase() ? (
                <p>External executor required.</p>
              ) : !walletReadOnly &&
                !s.net.demo &&
                connected &&
                ["Active", "Waiting"].includes(detail.status) ? (
                <ExecutionSupport
                  eligible={eligible}
                  open={detail.p.executor === zeroAddress}
                  existing
                />
              ) : null}
              {detail.status === "Waiting" && (
                <p>Vault balance is below the transfer amount or minimum balance.</p>
              )}
              {["Active", "Waiting"].includes(detail.status) &&
                (walletReadOnly ? (
                  <details className="preview-revoke">
                    <summary>
                      <ShieldCheck />
                      Preview revocation
                    </summary>
                    <p>
                      Revoking this rule would permanently stop its future runs. The{" "}
                      {decimal(detail.spent)} dUSD already spent would remain paid. This example stays
                      unchanged.
                    </p>
                  </details>
                ) : (
                  <>
                    <SignerLine s={s} w={w} />
                    {liveTestnet && <SubmitRun s={s} m={failure ? undefined : m} w={w} rule={detail} />}
                    {liveTestnet && !connected ? (
                      <p>
                        This public rule belongs to its vault owner. Connect to manage your own vault.
                      </p>
                    ) : (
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
                  </>
                ))}
              <h3>Execution history</h3>
              {!jobs.some((j) => j.id === detail.id) && (
                <p>{health ? "No recent indexed executions." : "Execution data unavailable."}</p>
              )}
              {jobs.filter((j) => j.id === detail.id).map(transaction)}
            </>
          ) : (
            job && (
              <>
                {badge(job.state)}
                {walletReadOnly && <p className="preview-notice">Example vault · Recorded execution</p>}
                <p className="hash">ID · {job.id}</p>
                {job.hash && (
                  <p className="hash">
                    {explorer ? (
                      <a target="_blank" rel="noreferrer" href={explorer + "/tx/" + job.hash}>
                        {job.hash}
                      </a>
                    ) : (
                      job.hash
                    )}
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
                    <b>{h.state}</b>{" "}
                    <time>{new Date(h.at).toISOString().replace("T", " ").replace("Z", " UTC")}</time>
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
export function mountConsole(root: Root) {
  if (import.meta.env.VITE_WALLET_READONLY === "true")
    return import("./preview")
      .then(({ previewSource }) => previewSource())
      .then((s) => root.render(<App s={s} />))
      .catch(() => root.render(<Entry />));
  return fetch("/deployment.json", { cache: "no-store", signal: AbortSignal.timeout(8000) })
    .then((r) => {
      if (!r.ok) throw Error("Missing deployment");
      return r.json();
    })
    .then((d) => root.render(<App s={source(d)} />))
    .catch(() => {
      document.title = "Console offline · Relayloom";
      root.render(<Entry />);
    });
}

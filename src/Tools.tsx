import {
  ArrowUpRight,
  Boxes,
  Braces,
  CodeXml,
  Cpu,
  Database,
  Layers3,
  Network,
  RefreshCw,
  Server,
} from "lucide-react";
import type { Status } from "../engine/src/types";
import { CopyValue } from "./ConsoleNav";
import type { Snapshot, Source } from "./console";
import { decimal } from "./network";
import { liveTestnet, walletReadOnly } from "./routes";

export function VaultDetails({
  m,
  mint,
  inspect,
}: {
  m: Snapshot;
  mint: () => void;
  inspect: () => void;
}) {
  const active = m.rules.filter((r) => r.status === "Active"),
    waiting = m.rules.filter((r) => r.status === "Waiting");
  const spending = m.rules.reduce((sum, r) => sum + r.spent, 0n);
  const limits = active.reduce((sum, r) => sum + r.p.limit - r.spent, 0n);
  return (
    <div className="tool-grid">
      <section className="box">
        <div className="row">
          <h2>Vault details</h2>
          <button onClick={mint}>Mint test tokens</button>
        </div>
        <dl>
          <div>
            <dt>Vault owner</dt>
            <dd className="hash copyline">
              <span>{m.owner}</span>
              <CopyValue value={m.owner} label="vault owner" />
            </dd>
          </div>
          <div>
            <dt>{walletReadOnly ? "Example wallet" : "Wallet balance"}</dt>
            <dd>{decimal(m.wallet)} dUSD</dd>
          </div>
          <div>
            <dt>Executed transfers</dt>
            <dd>{decimal(spending)} dUSD</dd>
          </div>
        </dl>
        <p>dUSD is a freely mintable test token. Deposits are shared across all permissions.</p>
      </section>
      <section className="box">
        <div className="row">
          <h2>Spending authority</h2>
          <button className="text" onClick={inspect}>
            Inspect <ArrowUpRight />
          </button>
        </div>
        <dl>
          <div>
            <dt>Active permissions</dt>
            <dd>{active.length}</dd>
          </div>
          <div>
            <dt>Waiting for funds</dt>
            <dd>{waiting.length}</dd>
          </div>
          <div>
            <dt>Unspent active limits</dt>
            <dd>{decimal(limits)} dUSD</dd>
          </div>
        </dl>
        <p>
          Limits are independent. Funds are never reserved. Waiting rules may resume when you deposit.
        </p>
      </section>
    </div>
  );
}
export function Infra({
  m,
  s,
  health,
  refresh,
}: {
  m: Snapshot;
  s: Source;
  health?: Status;
  refresh: () => void;
}) {
  return (
    <>
      <section className="pipeline">
        {(
          [
            [Boxes, s.net.chain.name, "Block " + m.blockNumber],
            [Database, "Indexer", health ? "Block " + health.head : "Unknown"],
            [Layers3, "Queue", health ? health.queued + " queued" : "Unknown"],
            [
              Cpu,
              "Workers",
              health ? health.workers + (walletReadOnly ? " at capture" : " online") : "Unknown",
            ],
          ] as const
        ).map(([Icon, title, value]) => (
          <div key={title}>
            <span className="unit">
              <Icon />
            </span>
            <div>
              <b>{title}</b>
              <small>{value}</small>
            </div>
          </div>
        ))}
      </section>
      <div className="tool-grid">
        <section className="box">
          <div className="row">
            <h2>
              <Server />
              Execution service
            </h2>
            {!walletReadOnly && (
              <button className="text" onClick={refresh}>
                <RefreshCw />
                Refresh
              </button>
            )}
          </div>
          <dl>
            {[
              ["Submitted", health?.pending],
              ["Dead letters", health?.dead],
              ["Retries", health?.retries],
              ["Mean preparation", health?.latencyMs != null ? health.latencyMs + " ms" : undefined],
            ].map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v ?? "Unavailable"}</dd>
              </div>
            ))}
          </dl>
          <p>
            {walletReadOnly
              ? "These readings come from the recorded example. No worker runs in this console."
              : "Scheduling is operator-run. Any executor can process a permissionless grant."}
          </p>
        </section>
        <section className="box">
          <h2>
            <Network />
            Network
          </h2>
          <dl>
            <div>
              <dt>Chain ID</dt>
              <dd className="hash">{s.d.chainId}</dd>
            </div>
            <div>
              <dt>Executor</dt>
              <dd className="hash copyline">
                <span>{s.d.executor}</span>
                <CopyValue value={s.d.executor} label="executor" />
              </dd>
            </div>
            {health?.providers.map((p) => (
              <div key={p.name}>
                <dt>{p.name}</dt>
                <dd className={"state " + (p.ok ? "active" : "dead")}>
                  <i />
                  {p.ok ? (p.latencyMs != null ? p.latencyMs + " ms" : "Online") : "Offline"}
                </dd>
              </div>
            ))}
          </dl>
          <p>
            {walletReadOnly
              ? "Network and provider readings reflect the time of capture."
              : "Chain and indexer heights update independently. Temporary differences are expected."}
          </p>
        </section>
      </div>
    </>
  );
}

export function Developers({ m, s }: { m: Snapshot; s: Source }) {
  const sample =
    'import { loomAbi } from "@relayloom/sdk"\n\nawait client.readContract({\n  address: "' +
    s.d.loom +
    '",\n  abi: loomAbi,\n  functionName: "vaults",\n  args: ["' +
    m.owner +
    '"]\n})';
  return (
    <>
      <div className="tool-grid">
        <section className="box">
          <h2>
            <Boxes />
            {walletReadOnly ? "Example deployment" : "Deployment"}
          </h2>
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
                <dd className="hash copyline">
                  {liveTestnet &&
                  typeof v === "string" &&
                  v.startsWith("0x") &&
                  s.net.chain.blockExplorers ? (
                    <a
                      target="_blank"
                      rel="noreferrer"
                      href={s.net.chain.blockExplorers.default.url + "/address/" + v}
                    >
                      {v}
                    </a>
                  ) : (
                    <span>{v}</span>
                  )}
                  {typeof v === "string" && v.startsWith("0x") && <CopyValue value={v} label={k} />}
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="box">
          <div className="row">
            <h2>
              <CodeXml />
              Read a vault
            </h2>
            <CopyValue value={sample} label="TypeScript sample" />
          </div>
          <pre>{sample}</pre>
          <p>
            {walletReadOnly ? (
              "Replace the example addresses with your local deployment before running."
            ) : (
              <>Use a viem public client on {s.net.chain.name} with the Relayloom SDK.</>
            )}
          </p>
        </section>
      </div>
      <section className="box endpoints">
        <h2>
          <Braces />
          {walletReadOnly ? "Local API reference" : "Read-only HTTP API"}
        </h2>
        {[
          ["/v1/status?owner=" + m.owner, "/v1/status?owner=address", "Job history and service health"],
          ...(liveTestnet
            ? [["/deployment.json", "/deployment.json", "Contracts and network"]]
            : [
                ["/health", "/health", "Worker readiness"],
                ["/metrics", "/metrics", "Prometheus metrics"],
              ]),
        ].map(([path, label, summary]) =>
          walletReadOnly ? (
            <div className="endpoint" key={path}>
              <span>GET</span>
              <code>{label}</code>
              <span>{summary}</span>
              <CopyValue label={label} value={path} />
            </div>
          ) : (
            <a
              key={path}
              href={s.api + path}
              target={liveTestnet ? "_blank" : undefined}
              rel="noreferrer"
            >
              <span>GET</span>
              <code>{label}</code>
              <span>{summary}</span>
              <ArrowUpRight />
            </a>
          ),
        )}
      </section>
    </>
  );
}

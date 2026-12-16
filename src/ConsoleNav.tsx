import {
  Activity,
  ArrowUpRight,
  Check,
  ChevronRight,
  CodeXml,
  Copy,
  LayoutGrid,
  Network,
  Search,
  Server,
  Vault,
  Workflow,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Status } from "../engine/src/types";
import { description, type Rule, type Snapshot } from "./console";
import { Modal, short } from "./network";

export const nav = {
  Overview: LayoutGrid,
  Automations: Workflow,
  Vault,
  Executions: Activity,
  Infrastructure: Server,
  Developers: CodeXml,
};
export type Page = keyof typeof nav;
const labels = {
  Overview: "Home",
  Automations: "Rules",
  Vault: "Vault",
  Executions: "Runs",
  Infrastructure: "Infra",
  Developers: "Dev",
};
const pages = Object.keys(nav) as Page[];
export function CopyValue({ value, label }: { value: string; label: string }) {
  const [result, setResult] = useState("");
  useEffect(() => {
    if (!result) return;
    const t = setTimeout(() => setResult(""), 2200);
    return () => clearTimeout(t);
  }, [result]);
  return (
    <button
      className="copy"
      aria-label={result || "Copy " + label}
      title={result || "Copy " + label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setResult("Copied");
        } catch {
          setResult("Copy unavailable");
        }
      }}
    >
      {result === "Copied" ? <Check /> : <Copy />}
      {result && <small role="status">{result}</small>}
    </button>
  );
}

function Command({
  m,
  close,
  onPage,
  onRule,
}: {
  m?: Snapshot;
  close: () => void;
  onPage: (name: Page) => void;
  onRule: (rule: Rule) => void;
}) {
  const [query, setQuery] = useState("");
  const q = query.toLowerCase().trim();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const entries = [
    ...pages.map((name) => ({
      id: name,
      label: name,
      detail: "Go to",
      terms: name,
      Icon: nav[name],
      choose: () => onPage(name),
    })),
    ...(m?.rules.map((r) => ({
      id: r.id,
      label: description(r.p),
      detail: r.status + "  " + short(r.id),
      terms: [r.id, description(r.p), ...r.p.recipients].join(" "),
      Icon: Workflow,
      choose: () => onRule(r),
    })) ?? []),
  ].filter((item) => item.terms.toLowerCase().includes(q));
  return (
    <Modal title="Search workspace" close={close}>
      <div className="command">
        <Search />
        <input
          placeholder="Pages, automations, IDs or recipients"
          ref={input}
          aria-label="Search workspace"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && entries.length) {
              e.preventDefault();
              close();
              entries[0].choose();
            }
          }}
        />
      </div>
      <div className="results">
        {entries.map(({ id, label, detail, Icon, choose }) => (
          <button
            key={id}
            onClick={() => {
              close();
              choose();
            }}
          >
            <Icon />
            {label}
            <small>{detail}</small>
            <ArrowUpRight />
          </button>
        ))}
        {!entries.length && <p>No results. Try a page name or rule ID.</p>}
      </div>
    </Modal>
  );
}

export function ConsoleNav({
  page,
  go,
  m,
  health,
  open,
  disabled,
}: {
  page: Page;
  go: (page: Page) => void;
  m?: Snapshot;
  health?: Status;
  open: (r: Rule) => void;
  disabled: boolean;
}) {
  const [search, setSearch] = useState(false);
  const showCommand = search && !disabled;
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (!disabled && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch((v) => !v);
      }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [disabled]);
  function item(name: Page) {
    const Icon = nav[name];
    return (
      <button
        key={name}
        aria-label={name}
        title={name}
        onClick={() => go(name)}
        aria-current={page === name ? "page" : undefined}
      >
        <Icon />
        <span data-mobile={labels[name]}>{name}</span>
      </button>
    );
  }
  return (
    <aside>
      <div className="brand-row">
        <a className="brand" href="/about.html" title="Product overview and simulator">
          <img alt="" src="/mark.svg" />
          Relayloom
        </a>
        <button
          className="search"
          aria-label="Search workspace"
          aria-keyshortcuts="Control+k Meta+k"
          onClick={() => setSearch(true)}
        >
          <Search />
          <span>Search</span>
          <kbd />
        </button>
      </div>
      <nav aria-label="Workspace">
        <div>
          <h2>Workspace</h2>
          {pages.slice(0, 4).map(item)}
        </div>
        <div>
          <h2>System</h2>
          {pages.slice(4).map(item)}
        </div>
      </nav>
      <div className="railfoot">
        <button onClick={() => go("Infrastructure")}>
          <span className="railicon">
            <Network />
          </span>
          <span>
            Executor{" "}
            <small className={health?.workers ? "online" : ""}>
              <i />
              {health?.workers
                ? health.workers + (health.workers === 1 ? " worker online" : " workers online")
                : health
                  ? "Offline"
                  : "Checking service"}
            </small>
          </span>
          <ChevronRight />
        </button>
      </div>
      {showCommand && <Command m={m} close={() => setSearch(false)} onPage={go} onRule={open} />}
    </aside>
  );
}

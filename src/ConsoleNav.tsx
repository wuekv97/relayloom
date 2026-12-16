import {
  Activity,
  ArrowUpRight,
  Check,
  CodeXml,
  Copy,
  LayoutGrid,
  Search,
  Server,
  Vault,
  Workflow,
} from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { description, type Rule, type Snapshot } from "./console";
import { Modal, short } from "./network";
import { homePath } from "./routes";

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
  children,
  open,
  disabled,
}: {
  page: Page;
  go: (page: Page) => void;
  m?: Snapshot;
  children: ReactNode;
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
    <header className="mast">
      <div className="rail">
        <a className="brand" href={homePath} title="Product overview and simulator">
          <img alt="" src="/mark.svg" />
          Relayloom
        </a>
        <nav aria-label="Workspace">{pages.map(item)}</nav>
        <button
          className="search"
          aria-label="Search workspace"
          aria-keyshortcuts="Control+k Meta+k"
          title="Search (⌘ K)"
          onClick={() => setSearch(true)}
        >
          <Search />
        </button>
        {children}
      </div>
      {showCommand && <Command m={m} close={() => setSearch(false)} onPage={go} onRule={open} />}
    </header>
  );
}

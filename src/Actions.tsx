import {
  createPermission,
  loomAbi,
  type Permission,
  permissionId,
  tokenAbi,
  typedPermission,
} from "@relayloom/sdk";
import { ArrowRight, Clock, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { useState } from "react";
import { encodeFunctionData, formatUnits, getAddress, zeroAddress } from "viem";
import { cadence, type Snapshot, type Source, timestamp, total } from "./console";
import { decimal, message, units, type useWallet } from "./network";
import { ExecutionSupport, sponsorship } from "./Pilot";
import { recovery } from "./recovery";
import { liveTestnet, walletReadOnly } from "./routes";
import { SignerLine } from "./Wallet";

type Props = { s: Source; m: Snapshot; w: ReturnType<typeof useWallet>; close: () => void };
export type Money = "Deposit" | "Withdraw" | "Mint" | "Create vault";
// The form and review reuse a scrollable native dialog. Start each review
// at its heading even when the editor was scrolled to its last input.
function focusPreview(heading: HTMLHeadingElement | null) {
  if (!heading) return;
  heading.focus({ preventScroll: true });
  heading.closest("dialog")?.scrollTo(0, 0);
}

function PreviewNotice() {
  return (
    <p className="preview-notice">
      <b>Example vault</b> · Preview only. No signatures or transactions.
    </p>
  );
}

export function Transfer({ s, m, w, action, close }: { action: Money } & Props) {
  const [value, setValue] = useState("");
  const [review, setReview] = useState(false);
  const create = action === "Create vault";
  const max = action === "Withdraw" ? m.balance : action === "Mint" ? 10000_000000n : m.wallet;
  let amount = 0n;
  try {
    amount = units(value);
  } catch {
    /* User is typing. */
  }
  async function submit() {
    if (walletReadOnly) {
      setReview(true);
      return;
    }
    await w.run(async () => {
      if (create)
        return w.send(
          s.d.loom,
          encodeFunctionData({ abi: loomAbi, functionName: "createVault" }),
          "vault creation",
        );
      if (action === "Mint")
        return w.send(
          s.d.token,
          encodeFunctionData({ abi: tokenAbi, functionName: "faucet", args: [amount] }),
          "test token mint",
        );
      if (action === "Deposit")
        await w.send(
          s.d.token,
          encodeFunctionData({ abi: tokenAbi, functionName: "approve", args: [s.d.loom, amount] }),
          "approval",
        );
      await w.send(
        s.d.loom,
        encodeFunctionData({
          abi: loomAbi,
          functionName: action === "Deposit" ? "deposit" : "withdraw",
          args: [amount],
        }),
        action.toLowerCase(),
      );
    });
  }
  if (walletReadOnly && review) {
    const change = action === "Withdraw" ? -amount : action === "Deposit" ? amount : 0n;
    const after = m.wallet - change + (action === "Mint" ? amount : 0n);
    return (
      <>
        <h3 className="intent" ref={focusPreview} tabIndex={-1}>
          <ShieldCheck />
          {action} preview
        </h3>
        <dl>
          <div>
            <dt>Example owner</dt>
            <dd className="hash">{m.owner}</dd>
          </div>
          {!create && (
            <div>
              <dt>Amount</dt>
              <dd>{formatUnits(amount, 6)} dUSD</dd>
            </div>
          )}
          <div>
            <dt>Vault after</dt>
            <dd>{formatUnits(m.balance + change, 6)} dUSD</dd>
          </div>
          <div>
            <dt>Example wallet after</dt>
            <dd>{formatUnits(after, 6)} dUSD</dd>
          </div>
        </dl>
        <PreviewNotice />
        <div className="actions">
          <button onClick={() => setReview(false)}>Edit</button>
          <button className="cta" onClick={close}>
            Close preview
          </button>
        </div>
      </>
    );
  }
  return (
    <>
      {walletReadOnly && <PreviewNotice />}
      <SignerLine s={s} w={w} />
      {create ? (
        <p>
          Register a dUSD vault for your wallet on {s.net.chain.name}. Only your account can withdraw
          funds.
        </p>
      ) : (
        <>
          <div className="token-field">
            <label>
              Amount in dUSD
              <input
                inputMode="decimal"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="0.00"
              />
            </label>
            <span className="currency-badge">dUSD</span>
            <div className="row">
              <small>
                {action === "Mint" ? "Limit" : "Available"} · {decimal(max, 6, max % 10000n ? 6 : 2)}
              </small>
              <div className="presets">
                {[25n, 50n, 100n].map((n) => (
                  <button
                    key={String(n)}
                    type="button"
                    onClick={() => setValue(formatUnits((max * n) / 100n, 6))}
                  >
                    {n === 100n ? "Max" : n + "%"}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {amount > max && (
            <p role="alert">
              {action === "Mint" ? "Amount exceeds the mint limit." : "Insufficient balance."}
            </p>
          )}
          <p>
            {action === "Deposit"
              ? walletReadOnly
                ? "Review how this deposit would change the example balances."
                : "Approve this exact amount, then confirm the deposit."
              : action === "Withdraw"
                ? "Unfunded schedules will wait for a top-up."
                : "Test tokens have no monetary value."}
          </p>
        </>
      )}
      <button
        className="cta full"
        disabled={!!w.pending || !!w.notice || (!create && (!amount || amount > max))}
        onClick={submit}
      >
        {walletReadOnly ? "Preview" : "Confirm"} {action.toLowerCase()}
      </button>
    </>
  );
}
export function Scope({ p }: { p: Permission }) {
  return (
    <dl>
      <div>
        <dt>Per execution</dt>
        <dd>{formatUnits(total(p), 6)} dUSD</dd>
      </div>
      {p.recipients.map((to, i) => (
        <div key={to + String(i + 1)}>
          <dt>{formatUnits(p.amounts[i], 6)} to</dt>
          <dd className="hash">{to}</dd>
        </div>
      ))}
      <div>
        <dt>Spending limit</dt>
        <dd>{formatUnits(p.limit, 6)} dUSD</dd>
      </div>
      <div>
        <dt>Minimum balance</dt>
        <dd>{formatUnits(p.minBalance, 6)} dUSD</dd>
      </div>
      <div>
        <dt>Schedule</dt>
        <dd>{cadence(p.interval)}</dd>
      </div>
      <div>
        <dt>Starts · UTC</dt>
        <dd>{timestamp(p.start, true)}</dd>
      </div>
      <div>
        <dt>Expires · UTC</dt>
        <dd>{timestamp(p.end, true)}</dd>
      </div>
      <div>
        <dt>Executor</dt>
        <dd className="hash">{p.executor === zeroAddress ? "Permissionless" : p.executor}</dd>
      </div>
      <div>
        <dt>Token</dt>
        <dd className="hash">{p.token}</dd>
      </div>
      <div>
        <dt>{walletReadOnly ? "Example owner" : "Owner"}</dt>
        <dd className="hash">{p.owner}</dd>
      </div>
      <div>
        <dt>Nonce</dt>
        <dd className="hash">{String(p.nonce)}</dd>
      </div>
    </dl>
  );
}
export function Composer({ s, w, m, eligible, close }: Props & { eligible?: boolean }) {
  const designated = walletReadOnly || s.net.demo || eligible === true;
  const [mode, setMode] = useState("Recurring payment");
  const [rows, setRows] = useState([{ id: 1, to: "", amount: "" }]);
  const journal = walletReadOnly ? undefined : recovery(s.d, m.owner);
  const [restored] = useState(() => {
    try {
      return { grant: journal?.read() };
    } catch {
      return { failure: true };
    }
  });
  const [locked, setLocked] = useState(!!restored.grant);
  const [grant, setGrant] = useState<Permission | undefined>(restored.grant);
  const [resolution, setResolution] = useState("");
  const [error, setError] = useState("");
  const [delay, setDelay] = useState("30");
  const [interval, setInterval] = useState("86400");
  const [lifetime, setLifetime] = useState("30");
  const [limit, setLimit] = useState("");
  const [minimum, setMinimum] = useState("");
  const [open, setOpen] = useState(false);
  const single = mode === "One-time transfer";
  const batch = mode === "Treasury distribution";
  function review() {
    if (!open && !designated) return;
    try {
      const outputs = batch ? rows : rows.slice(0, 1);
      const start = (walletReadOnly ? BigInt(Math.floor(Date.now() / 1000)) : m.now) + BigInt(delay);
      const amounts = outputs.map((row) => units(row.amount));
      const p = createPermission(s.d, {
        owner: m.owner,
        amounts,
        recipients: outputs.map((row) => getAddress(row.to)),
        executor: open ? zeroAddress : s.d.executor,
        limit: single ? amounts[0] : units(limit),
        minBalance: mode === "Conditional payment" ? units(minimum) : 0n,
        start,
        end: start + BigInt(lifetime) * 86400n,
        interval: single ? 0n : BigInt(interval),
      });
      if (mode === "Conditional payment" && !p.minBalance)
        throw Error("Minimum balance must be positive.");
      setGrant(p);
      setError("");
    } catch (e) {
      setError(message(e));
    }
  }
  async function resolveGrant(p: Permission, invalidate = false) {
    if (walletReadOnly || !journal) return;
    await w.run(async () => {
      const contract = { address: s.d.loom, abi: loomAbi } as const;
      const wallet = await w.signer();
      if (
        wallet.account.address.toLowerCase() !== p.owner.toLowerCase() ||
        (await wallet.getChainId()) !== s.d.chainId
      )
        throw Error("Check wallet account and network.");
      const id = permissionId(s.d.chainId, s.d.loom, p);
      const consumed = await s.net.client.readContract({
        ...contract,
        functionName: "used",
        args: [p.owner, p.nonce],
      });
      if (consumed) {
        const rule = await s.net.client.readContract({
          ...contract,
          functionName: "permission",
          args: [id],
        });
        journal.clear();
        setResolution(
          rule.owner === zeroAddress
            ? "This nonce has already been consumed. This rule cannot activate."
            : "This rule already registered. Look up its ID in Automations and revoke it there if needed.",
        );
        return "already-used";
      }
      if (invalidate) {
        await w.send(
          s.d.loom,
          encodeFunctionData({ abi: loomAbi, functionName: "invalidateNonce", args: [p.nonce] }),
          "nonce invalidation",
        );
        setResolution("Nonce invalidated. This signed rule cannot activate.");
      } else {
        // Eligibility may change while a permission is under review. Never
        // change its signed executor or block nonce invalidation on a failed check.
        if (!s.net.demo && p.executor !== zeroAddress) {
          w.setPending("Checking execution sponsorship…");
          const latest = await s.observe(p.owner).catch(() => undefined);
          if (p.executor.toLowerCase() !== s.d.executor.toLowerCase() || sponsorship(latest) !== true)
            throw Error("Execution sponsorship could not be confirmed. No new signature was requested.");
        }
        const signer = await w.signer();
        journal.lock(p);
        setLocked(true);
        w.setPending("Sign the EIP-712 permission…");
        const signature = await signer.signTypedData(typedPermission(s.d.chainId, s.d.loom, p));
        await w.send(
          s.d.loom,
          encodeFunctionData({ abi: loomAbi, functionName: "activate", args: [p, signature] }),
          "activation",
        );
      }
      journal.clear();
    });
  }
  if (restored.failure)
    return (
      <p role="alert">
        Cannot access the recovery record. Check browser session storage and review earlier grants
        on-chain before signing.
      </p>
    );
  if (walletReadOnly && grant) {
    const batch = total(grant);
    const window = grant.interval ? (grant.end - grant.start) / grant.interval + 1n : 1n;
    const runs = grant.limit / batch < window ? grant.limit / batch : window;
    return (
      <>
        <h3 className="intent" ref={focusPreview} tabIndex={-1}>
          <ShieldCheck />
          Permission preview
        </h3>
        <PreviewNotice />
        <p>
          Up to {String(runs)} {runs === 1n ? "run" : "runs"} · {formatUnits(batch * runs, 6)} dUSD in
          total if the example vault meets every condition.
        </p>
        <Scope p={grant} />
        <div className="actions">
          <button onClick={() => setGrant(undefined)}>Edit</button>
          <button className="cta" onClick={close}>
            Close preview
          </button>
        </div>
      </>
    );
  }
  if (!walletReadOnly && grant)
    return (
      <>
        <h3 className="intent" ref={liveTestnet ? focusPreview : undefined} tabIndex={-1}>
          <ShieldCheck />
          Review permission · EIP-712
        </h3>
        <Scope p={grant} />
        <p className="hash">
          Contract · {s.d.loom} / {s.d.chainId}
        </p>
        <p className="hash">ID · {permissionId(s.d.chainId, s.d.loom, grant)}</p>
        <p>
          Signing authorizes these transfers without further prompts. Anyone with the signature can
          activate it. Cancelling activation does not cancel a signature. Revoke on-chain to stop future
          runs.
        </p>
        {!s.net.demo && !w.notice && (
          <ExecutionSupport eligible={eligible} open={grant.executor === zeroAddress} />
        )}
        <SignerLine s={s} w={w} />
        {resolution && <p>{resolution}</p>}
        {locked && !w.notice && !w.pending && (
          <p role="alert">
            Unresolved authorization. Retry this same permission or invalidate its nonce. Until the chain
            confirms one outcome, do not sign another rule. Keep this tab open for recovery.
          </p>
        )}
        {!w.notice && (
          <div className="actions">
            {locked ? (
              <button
                className="danger"
                disabled={!!w.pending}
                onClick={() => resolveGrant(grant, true)}
              >
                Invalidate nonce
              </button>
            ) : (
              <button
                disabled={!!w.pending}
                onClick={() => {
                  w.clear();
                  setGrant(undefined);
                }}
              >
                Edit
              </button>
            )}
            <button
              className="cta"
              disabled={!!w.pending || (!designated && grant.executor !== zeroAddress)}
              onClick={() => resolveGrant(grant)}
            >
              {locked ? "Retry same rule" : "Sign & activate"}
            </button>
          </div>
        )}
      </>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        review();
      }}
    >
      <div className="intent">
        <ShieldCheck />
        Set spending rules <ArrowRight /> {walletReadOnly ? "Preview" : "Review & sign"}
      </div>
      {walletReadOnly && <PreviewNotice />}
      <label>
        Automation type
        <select value={mode} onChange={(e) => setMode(e.target.value)}>
          {[
            "Recurring payment",
            "Treasury distribution",
            "Conditional payment",
            "One-time transfer",
          ].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      {(batch ? rows : rows.slice(0, 1)).map((r, i) => (
        <div className="targets" key={r.id}>
          <label>
            Recipient {i + 1}
            <input
              required
              placeholder="0x…"
              value={r.to}
              onChange={(e) =>
                setRows(rows.map((row) => (row === r ? { ...row, to: e.target.value } : row)))
              }
            />
          </label>
          <label>
            Amount · dUSD
            <input
              required
              placeholder="0.00"
              inputMode="decimal"
              value={r.amount}
              onChange={(e) =>
                setRows(rows.map((row) => (row === r ? { ...row, amount: e.target.value } : row)))
              }
            />
          </label>
          {i > 0 && (
            <button
              type="button"
              aria-label="Remove recipient"
              onClick={() => setRows(rows.filter((row) => row !== r))}
            >
              <Trash2 />
            </button>
          )}
        </div>
      ))}
      {batch && rows.length < 16 && (
        <button
          type="button"
          onClick={() => setRows([...rows, { id: rows.at(-1)!.id + 1, to: "", amount: "" }])}
        >
          <Plus />
          Add recipient
        </button>
      )}
      {!single && (
        <div className="fields">
          <label>
            Interval · seconds
            <input
              type="number"
              min="1"
              required
              value={interval}
              onChange={(e) => setInterval(e.target.value)}
            />
          </label>
          <label>
            Total limit · dUSD
            <input
              required
              value={limit}
              placeholder="0.00"
              onChange={(e) => setLimit(e.target.value)}
            />
          </label>
        </div>
      )}
      {!single && (
        <div className="presets cadence">
          <Clock />
          {(
            [
              ["3600", "Hourly"],
              ["86400", "Daily"],
              ["604800", "Weekly"],
              ["2592000", "30 days"],
            ] as const
          ).map(([v, label]) => (
            <button key={v} type="button" aria-pressed={interval === v} onClick={() => setInterval(v)}>
              {label}
            </button>
          ))}
        </div>
      )}
      {mode === "Conditional payment" && (
        <label>
          Minimum vault balance · dUSD
          <input required value={minimum} onChange={(e) => setMinimum(e.target.value)} />
        </label>
      )}
      <div className="fields">
        <label>
          Start delay · seconds
          <input
            type="number"
            min="0"
            required
            value={delay}
            onChange={(e) => setDelay(e.target.value)}
          />
        </label>
        <label>
          Valid for · days
          <input
            type="number"
            min="1"
            max="3650"
            required
            value={lifetime}
            onChange={(e) => setLifetime(e.target.value)}
          />
        </label>
      </div>
      <label>
        Execution access
        <select value={open ? "any" : "worker"} onChange={(e) => setOpen(e.target.value === "any")}>
          <option value="worker" disabled={!designated}>
            {designated ? "Designated executor" : "Designated executor · unavailable"}
          </option>
          <option value="any">
            {liveTestnet ? "Permissionless · anyone can pay gas" : "Permissionless"}
          </option>
        </select>
      </label>
      {!walletReadOnly && !s.net.demo && <ExecutionSupport eligible={eligible} open={open} />}
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={!open && !designated} className="cta full">
        Review permission <ArrowRight />
      </button>
    </form>
  );
}

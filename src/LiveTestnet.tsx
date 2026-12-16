import { loomAbi } from "@relayloom/sdk";
import { ArrowUpRight, Clock, RefreshCw, Zap } from "lucide-react";
import { useState } from "react";
import { encodeFunctionData, formatEther, type Hash, zeroAddress } from "viem";
import { CopyValue } from "./ConsoleNav";
import { type Rule, type Snapshot, type Source, timestamp } from "./console";
import { decimal, message, short, useData, type useWallet } from "./network";
import { fieldnet, gasToken, liveTestnet, testnetName } from "./routes";

type Context = { s: Source; w: ReturnType<typeof useWallet>; m?: Snapshot };
const claimBelow = 10n ** 15n;

export function NetworkStrip({
  s,
  m,
  w,
  interval,
  revision,
  refresh,
}: Context & {
  interval: number;
  revision: number;
  refresh: () => void;
}) {
  const account = w.address;
  const [requesting, setRequesting] = useState(false);
  const [hash, setHash] = useState<Hash>();
  const [error, setError] = useState("");
  const gas = useData(
    async () => {
      if (!account || (await s.net.client.getChainId()) !== s.d.chainId) throw Error("Check network");
      return s.net.client.getBalance({ address: account });
    },
    account ?? "",
    account ? interval : 0,
    revision,
  );
  const amount = gas.failure ? undefined : gas.data;
  const canClaim = fieldnet && account && amount !== undefined && amount < claimBelow;
  const explorer = s.net.chain.blockExplorers?.default.url;
  async function claim() {
    if (!fieldnet || !canClaim || requesting || w.pending) return;
    setRequesting(true);
    setError("");
    setHash(undefined);
    try {
      // Check the current session after any potentially slow public RPC read.
      const current = await s.net.client.getBalance({ address: account });
      if (current >= claimBelow) throw Error("This wallet already has at least 0.001 TETH.");
      const wallet = await w.signer();
      if (wallet.account.address !== account) throw Error("Check the connected wallet.");
      const response = await fetch("/faucet", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ address: account }),
        signal: AbortSignal.timeout(20000),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || typeof result.hash !== "string" || !/^0x[\da-f]{64}$/i.test(result.hash))
        throw Error(
          typeof result.error === "string" ? result.error : "Test gas is unavailable. Try again later.",
        );
      const tx = result.hash as Hash;
      setHash(tx);
      const receipt = await s.net.client.waitForTransactionReceipt({ hash: tx, timeout: 90000 });
      if (receipt.status !== "success") throw Error("The test gas transaction reverted.");
    } catch (e) {
      setError(message(e));
    } finally {
      setRequesting(false);
      gas.refresh();
    }
  }
  return (
    <section className="network-strip" aria-label="Test network">
      <div className="network-stamp">
        <b>{testnetName}</b>
        {m && (
          <span title={timestamp(m.now, true) + " UTC"}>
            {explorer ? (
              <a href={explorer + "/block/" + m.blockNumber} target="_blank" rel="noreferrer">
                Block {m.blockNumber.toLocaleString("en-US")} <ArrowUpRight />
              </a>
            ) : (
              "Block " + m.blockNumber.toLocaleString("en-US")
            )}
          </span>
        )}
      </div>
      <div className="network-wallet">
        {!account ? (
          <span>Operator test vault · Connect to view yours</span>
        ) : (
          <>
            <span title={amount === undefined ? "" : formatEther(amount) + " " + gasToken}>
              Gas ·{" "}
              {amount === undefined
                ? gas.failure
                  ? "Unavailable"
                  : "Reading…"
                : (amount > 0n && amount < 100000000000000n ? "<0.0001" : decimal(amount, 18, 4)) +
                  " " +
                  gasToken}
            </span>
            {(canClaim || requesting) && (
              <button className="text" disabled={requesting || !!w.pending} onClick={claim}>
                <Zap />
                {requesting ? "Requesting…" : "Get test gas"}
              </button>
            )}
          </>
        )}
        <button
          className="text"
          onClick={() => {
            gas.refresh();
            refresh();
          }}
          aria-label="Refresh network data"
        >
          <RefreshCw />
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {hash && (
        <small className="claim-status" role="status">
          Test gas {requesting ? "submitted" : error ? "transaction" : "confirmed"} · {short(hash)}
          <CopyValue label="test gas transaction hash" value={hash} />
        </small>
      )}
    </section>
  );
}

export function SubmitRun({ rule, s, w, m }: Context & { rule: Rule }) {
  if (
    !liveTestnet ||
    !w.address ||
    (rule.p.executor !== zeroAddress && rule.p.executor.toLowerCase() !== w.address.toLowerCase())
  )
    return null;
  const ready = m && rule.status === "Active" && m.now >= rule.next;
  return (
    <div className="self-run">
      {ready ? (
        <button
          className="cta full"
          disabled={!!w.notice || !!w.pending}
          onClick={() =>
            w.run(() =>
              w.send(
                s.d.loom,
                encodeFunctionData({
                  abi: loomAbi,
                  functionName: "execute",
                  args: [rule.id, rule.next],
                }),
                "payment",
              ),
            )
          }
        >
          <Zap />
          Run payment
        </button>
      ) : (
        <strong>
          <Clock />
          {rule.status === "Waiting"
            ? "Waiting for funds"
            : "Next payment · " + timestamp(rule.next, true) + " UTC"}
        </strong>
      )}
      <p>
        {ready
          ? "You pay the network fee in " + gasToken + ". The signed amounts come from this vault."
          : "You can submit this payment when the chain reaches its slot and the vault meets every condition."}
      </p>
    </div>
  );
}

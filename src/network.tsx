import { X } from "lucide-react";
import { type ReactNode, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import {
  type Address,
  BaseError,
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  type EIP1193Provider,
  formatUnits,
  getAddress,
  type Hex,
  http,
  parseUnits,
  zeroAddress,
} from "viem";
import { arbitrumSepolia, baseSepolia } from "viem/chains";
import type { WalletOption } from "./providers";
import { identity, readAccount, readBalance } from "./reader";
import { fieldnet, gasToken, liveTestnet, testnetId, testnetName } from "./routes";

// Keep this guard in the wallet module so the production bundler can drop
// every viem signing and transaction action from a read-only build.
const walletReadOnly = import.meta.env.VITE_WALLET_READONLY === "true";

declare global {
  interface Window {
    ethereum?: EIP1193Provider;
  }
}
export function network(id: number, localId: number, port: number, rpc?: string) {
  if (liveTestnet && (id !== testnetId || !rpc || new URL(rpc).protocol !== "https:"))
    throw Error("Invalid testnet configuration.");
  const local = !liveTestnet && id === localId;
  const url = local ? "http://127.0.0.1:" + port : rpc;
  const chain = local
    ? defineChain({
        id,
        name: "Anvil",
        nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
        rpcUrls: { default: { http: [url!] } },
      })
    : fieldnet
      ? defineChain({
          id: testnetId,
          name: testnetName,
          nativeCurrency: { name: "Test Ether", symbol: gasToken, decimals: 18 },
          rpcUrls: { default: { http: [url!] } },
        })
      : [baseSepolia, arbitrumSepolia].find((c) => c.id === id);
  if (!chain) throw Error("Unsupported chain. Check deployment.json.");
  const client = createPublicClient({
    chain,
    transport: http(url, {
      timeout: liveTestnet ? 12000 : 6000,
      retryCount: 1,
      batch: liveTestnet ? { batchSize: 24 } : true,
    }),
    pollingInterval: local ? 500 : 2500,
    cacheTime: 0,
  });
  const demo = !liveTestnet && local && ["127.0.0.1", "localhost"].includes(location.hostname);
  return { chain, client, demo };
}
export type Network = ReturnType<typeof network>;
export const short = (value: string) => value.slice(0, 6) + "…" + value.slice(-4);
export function decimal(value: bigint, decimals = 6, places = 2) {
  const [whole, fraction = ""] = formatUnits(value, decimals).split(".");
  const suffix = places ? "." + fraction.slice(0, places).padEnd(places, "0") : "";
  return BigInt(whole).toLocaleString("en-US") + suffix;
}
export function units(value: string, decimals = 6) {
  if (!new RegExp("^\\d{1,60}(?:\\.\\d{0," + decimals + "})?$").test(value))
    throw Error("Use a positive number with up to " + decimals + " decimal places.");
  return parseUnits(value, decimals);
}
export const message = (e: unknown) =>
  e instanceof BaseError
    ? e.shortMessage
    : e instanceof Error
      ? e.message
      : "Request failed. Check your connection.";
type Session = { address: Address; source: WalletOption | "local"; chainId: number };
const readOnlyError = "This console is read-only. Signatures and transactions are unavailable.";

export function useWallet(net: Network, refresh: () => void, onChange: () => void) {
  const { client, chain, demo } = net;
  const [session, setSession] = useState<Session>();
  const current = useRef<Session | undefined>(undefined);
  const [interruption, setInterruption] = useState("");
  const [pending, setPending] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [hash, setHash] = useState<Hex>();
  const address = session?.address;
  const source = session?.source;
  const providerName = source === "local" ? "Local wallet" : source?.name;
  function clear() {
    setError("");
    setNotice("");
    setHash(undefined);
  }
  function disconnect() {
    current.current = undefined;
    setSession(undefined);
    setInterruption("");
    clear();
  }
  function interrupt(reason: string) {
    if (!session || current.current !== session) return;
    disconnect();
    setInterruption(reason + " Reconnect to continue.");
    onChange();
  }
  // An operation may outlive a React render. Invalidate the selected signer
  // synchronously before re-rendering to prevent e.g. a second approval step.
  const providerChanged = useEffectEvent((reason: string) => interrupt(reason));
  useLayoutEffect(() => {
    if (!session || session.source === "local") return;
    const provider = session.source.provider;
    const accounts = (addresses: readonly string[]) => {
      if (addresses[0]?.toLowerCase() !== session.address.toLowerCase())
        providerChanged("Wallet account changed.");
    };
    const network = (id: string) => {
      if (Number(id) !== session.chainId) providerChanged("Wallet network changed.");
    };
    const lost = () => providerChanged("Wallet disconnected.");
    provider.on("accountsChanged", accounts);
    provider.on("chainChanged", network);
    provider.on("disconnect", lost);
    return () => {
      provider.removeListener("accountsChanged", accounts);
      provider.removeListener("chainChanged", network);
      provider.removeListener("disconnect", lost);
    };
  }, [session]);
  async function connect(choice: WalletOption | "local", signal: AbortSignal, localOwner: Address) {
    clear();
    setInterruption("");
    try {
      if (walletReadOnly) {
        if (choice === "local") throw Error(readOnlyError);
        const account = await readAccount(choice.provider, signal);
        if (signal.aborted) return false;
        const next = { ...account, source: choice };
        current.current = next;
        setSession(next);
        return true;
      }
      if (choice === "local" && !demo)
        throw Error("Local signing is only available on a loopback chain.");
      const wallet = createWalletClient({
        chain,
        transport:
          choice === "local"
            ? http(chain.rpcUrls.default.http[0])
            : custom(choice.provider, { retryCount: 0 }),
      });
      const [account] =
        choice === "local" ? await wallet.getAddresses() : await wallet.requestAddresses();
      if (!account || account === zeroAddress) throw Error("Wallet returned no accounts.");
      if (signal.aborted) return false;
      const selected = getAddress(account);
      if (choice === "local" && selected.toLowerCase() !== localOwner.toLowerCase())
        throw Error("Local signing account does not match the selected vault.");
      if ((await wallet.getChainId()) !== chain.id) {
        if (choice === "local") throw Error("Unexpected local network.");
        if (signal.aborted) return false;
        try {
          await wallet.switchChain({ id: chain.id });
        } catch (e) {
          // Only missing-chain errors can lead to the wallet's network setup
          // dialog. A rejected switch or cancelled connection must stop here.
          const cause =
            e instanceof BaseError
              ? e.walk((x) => typeof x === "object" && x !== null && "code" in x && x.code === 4902)
              : undefined;
          if (!liveTestnet || !cause || signal.aborted) throw e;
          await wallet.addChain({ chain });
          if (signal.aborted) return false;
          if ((await wallet.getChainId()) !== chain.id && !signal.aborted)
            await wallet.switchChain({ id: chain.id });
        }
      }
      if (signal.aborted) return false;
      const [walletChain, publicChain, [active]] = await Promise.all([
        wallet.getChainId(),
        client.getChainId(),
        wallet.getAddresses(),
      ]);
      if (walletChain !== chain.id || publicChain !== chain.id)
        throw Error("Check your connection to " + chain.name + ".");
      if (active?.toLowerCase() !== selected.toLowerCase())
        throw Error("Wallet account changed. Connect again.");
      if (signal.aborted) return false;
      const next = { address: selected, source: choice, chainId: chain.id };
      current.current = next;
      setSession(next);
      refresh();
      return true;
    } catch (e) {
      if (!signal.aborted) setError(message(e));
      return false;
    }
  }
  async function nativeBalance() {
    if (!walletReadOnly || !session || session.source === "local" || session !== current.current)
      throw Error("No connected wallet.");
    const { provider } = session.source;
    const verify = async () => {
      const account = await identity(provider);
      if (session !== current.current) throw Error("Wallet session ended.");
      if (account.address !== session.address || account.chainId !== session.chainId) {
        interrupt("Wallet account or network changed.");
        throw Error("Check your wallet.");
      }
    };
    await verify();
    const value = await readBalance(provider, session.address);
    await verify();
    return value;
  }
  async function signer() {
    if (walletReadOnly) throw Error(readOnlyError);
    if (!session || session !== current.current) throw Error("Connect a wallet to continue.");
    const { source, address } = session;
    if (source === "local" && !demo) throw Error("Local signer unavailable.");
    const wallet = createWalletClient({
      chain,
      account: address,
      transport:
        source === "local"
          ? http(chain.rpcUrls.default.http[0])
          : custom(source.provider, { retryCount: 0 }),
    });
    const [walletChain, publicChain, [account]] = await Promise.all([
      wallet.getChainId(),
      client.getChainId(),
      wallet.getAddresses(),
    ]);
    if (session !== current.current) throw Error("The wallet session ended.");
    if (walletChain !== chain.id || publicChain !== chain.id) {
      interrupt("Wallet network changed.");
      throw Error("Switch your wallet to " + chain.name + ".");
    }
    if (account?.toLowerCase() !== address.toLowerCase()) {
      interrupt("Wallet account changed.");
      throw Error("Check your active account.");
    }
    return wallet;
  }
  async function send(to: Address, data: Hex, label: string) {
    if (walletReadOnly) throw Error(readOnlyError);
    const wallet = await signer();
    const request = { account: wallet.account.address, to, data };
    setHash(undefined);
    setPending("Simulating " + label + "…");
    await client.call(request);
    const gas = await client.estimateGas(request);
    setPending("Confirm " + label + " in wallet…");
    const tx = await (await signer()).sendTransaction({ ...request, gas: (gas * 12n) / 10n + 50000n });
    setHash(tx);
    setPending("Pending " + label + " · " + short(tx));
    let superseded = false;
    const receipt = await client.waitForTransactionReceipt({
      hash: tx,
      timeout: 90000,
      onReplaced({ reason, transactionReceipt }) {
        if (reason !== "repriced") superseded = true;
        setHash(transactionReceipt.transactionHash);
      },
    });
    if (superseded)
      throw Error("Transaction cancelled or replaced. Check the winning receipt before retrying.");
    if (receipt.status !== "success")
      throw Error("Transaction reverted. Refresh balances and check limits.");
    return receipt.transactionHash;
  }
  async function run(action: () => Promise<unknown>) {
    if (walletReadOnly) {
      setError(readOnlyError);
      return false;
    }
    clear();
    setPending("Preparing transaction…");
    try {
      const result = await action();
      setNotice(result === "already-used" ? "Nonce status confirmed" : "Transaction confirmed");
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    } finally {
      setPending("");
      refresh();
    }
  }
  const status = (
    <div aria-live="polite">
      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
      {(pending || notice) && <p className="notice">{pending || notice}</p>}
      {hash && (!pending || liveTestnet) && (
        <small className="hash">
          {chain.blockExplorers ? (
            <a href={chain.blockExplorers.default.url + "/tx/" + hash} target="_blank" rel="noreferrer">
              {hash}
            </a>
          ) : (
            hash
          )}
        </small>
      )}
    </div>
  );
  return {
    address,
    source,
    providerName,
    walletChainId: session?.chainId,
    nativeBalance,
    interruption,
    connect,
    disconnect,
    run,
    send,
    clear,
    pending,
    setPending,
    status,
    notice,
    signer,
  };
}
// Pause background reads only. Wallet requests and pending receipt monitors
// have independent lifetimes, including while an extension has focus.
export function usePolling(local: boolean, connected: boolean) {
  const [mode, setMode] = useState<"active" | "idle" | "hidden">(() =>
    document.hidden ? "hidden" : "active",
  );
  useEffect(() => {
    if (local || !connected) return;
    let timer: number;
    function activity() {
      clearTimeout(timer);
      if (document.hidden) {
        setMode("hidden");
        return;
      }
      setMode("active");
      timer = window.setTimeout(() => setMode("idle"), 60000);
    }
    const events = ["visibilitychange", "pointerdown", "keydown", "scroll"];
    for (const event of events) document.addEventListener(event, activity, { passive: true });
    activity();
    return () => {
      clearTimeout(timer);
      for (const event of events) document.removeEventListener(event, activity);
    };
  }, [local, connected]);
  return (localMs: number, publicMs: number) =>
    local ? localMs : !connected || mode === "hidden" ? 0 : mode === "idle" ? 90000 : publicMs;
}

export function useData<T>(
  read: () => Promise<T>,
  key: string,
  interval: number | "once" = 6000,
  revision = 0,
) {
  const [data, setData] = useState<{ key: string; value: T }>();
  const [failure, setFailure] = useState("");
  const [version, setVersion] = useState(0);
  const reader = useRef(read);
  reader.current = read;
  // biome-ignore lint/correctness/useExhaustiveDependencies: version and revision invalidate the last poll after a receipt
  useEffect(() => {
    if (!interval) return;
    let stopped = false,
      failures = 0,
      timer: number;
    setFailure("");
    async function load() {
      try {
        const value = await reader.current();
        if (!stopped) {
          failures = 0;
          setData({ key, value });
          setFailure("");
        }
      } catch (e) {
        if (!stopped) {
          failures++;
          setFailure(message(e));
        }
      }
      if (!stopped && interval !== "once") {
        const delay = liveTestnet ? Math.min(120000, interval * 2 ** Math.min(failures, 4)) : interval;
        timer = window.setTimeout(load, delay);
      }
    }
    load();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [version, key, interval, revision]);
  return {
    data: data?.key === key ? data.value : undefined,
    failure,
    refresh: () => setVersion((x) => x + 1),
  };
}
export function Modal({
  title,
  children,
  close,
  busy,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <header>
        <h2 id="modal-title">{title}</h2>
        <button aria-label="Close" disabled={busy} onClick={close}>
          <X size={19} />
        </button>
      </header>
      {children}
    </dialog>
  );
}

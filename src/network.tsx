import { X } from "lucide-react";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  type Address,
  BaseError,
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  type EIP1193Provider,
  formatUnits,
  type Hex,
  http,
  parseUnits,
} from "viem";
import { arbitrumSepolia, baseSepolia } from "viem/chains";

declare global {
  interface Window {
    ethereum?: EIP1193Provider;
  }
}
export function network(id: number, localId: number, port: number, rpc?: string) {
  const local = id === localId;
  const url = local ? "http://127.0.0.1:" + port : rpc;
  const chain = local
    ? defineChain({
        id,
        name: "Anvil",
        nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
        rpcUrls: { default: { http: [url!] } },
      })
    : [baseSepolia, arbitrumSepolia].find((c) => c.id === id);
  if (!chain) throw Error("Unsupported chain. Check deployment.json.");
  const client = createPublicClient({
    chain,
    transport: http(url, { timeout: 6000, retryCount: 1, batch: true }),
    pollingInterval: 500,
    cacheTime: 0,
  });
  const demo = local && ["127.0.0.1", "localhost"].includes(location.hostname);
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
export function useWallet(net: Network, refresh: () => void) {
  const { client, chain, demo } = net;
  const [address, setAddress] = useState<Address>();
  const [injected, setInjected] = useState(false);
  const [pending, setPending] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [hash, setHash] = useState<Hex>();
  function clear() {
    setError("");
    setNotice("");
    setHash(undefined);
  }
  function disconnect() {
    setAddress(undefined);
    setInjected(false);
    clear();
  }
  useEffect(() => {
    const provider = window.ethereum;
    if (!provider || !injected) return;
    const reset = () => {
      setAddress(undefined);
      setInjected(false);
      setError("Wallet changed. Reconnect to continue.");
    };
    provider.on("accountsChanged", reset);
    provider.on("chainChanged", reset);
    return () => {
      provider.removeListener("accountsChanged", reset);
      provider.removeListener("chainChanged", reset);
    };
  }, [injected]);
  async function connect(browser: boolean) {
    clear();
    try {
      if (!browser && !demo) throw Error("Demo signing requires a local chain and loopback origin.");
      if (browser && !window.ethereum)
        throw Error("No browser wallet detected. Install an EIP-1193 wallet.");
      const wallet = createWalletClient({
        chain,
        transport: browser ? custom(window.ethereum!) : http(chain.rpcUrls.default.http[0]),
      });
      const [account] = browser ? await wallet.requestAddresses() : await wallet.getAddresses();
      if (!account) throw Error("Wallet returned no accounts.");
      if ((await wallet.getChainId()) !== chain.id) await wallet.switchChain({ id: chain.id });
      if ((await wallet.getChainId()) !== chain.id)
        throw Error("Switch your wallet to " + chain.name + ".");
      setInjected(browser);
      setAddress(account);
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    }
  }
  function signer() {
    if (!address || (!injected && !demo)) throw Error("Connect a wallet to continue.");
    return createWalletClient({
      chain,
      account: address,
      transport: injected ? custom(window.ethereum!) : http(chain.rpcUrls.default.http[0]),
    });
  }
  async function send(to: Address, data: Hex, label: string) {
    const wallet = signer();
    if ((await wallet.getChainId()) !== chain.id || (await client.getChainId()) !== chain.id)
      throw Error("Switch your wallet to " + chain.name + ".");
    const request = { account: wallet.account.address, to, data };
    setHash(undefined);
    setPending("Simulating " + label + "…");
    await client.call(request);
    const gas = await client.estimateGas(request);
    setPending("Confirm " + label + " in wallet…");
    const tx = await wallet.sendTransaction({ ...request, gas: (gas * 12n) / 10n + 50000n });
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
      {hash && !pending && (
        <small className="hash">
          {chain.blockExplorers ? (
            <a href={chain.blockExplorers.default.url + "/tx/" + hash}>{hash}</a>
          ) : (
            hash
          )}
        </small>
      )}
    </div>
  );
  return { address, connect, disconnect, run, send, clear, pending, setPending, status, notice, signer };
}
export function useData<T>(read: () => Promise<T>, key: string, interval = 6000, revision = 0) {
  const [data, setData] = useState<{ key: string; value: T }>();
  const [failure, setFailure] = useState("");
  const [version, setVersion] = useState(0);
  const reader = useRef(read);
  reader.current = read;
  // biome-ignore lint/correctness/useExhaustiveDependencies: version and revision invalidate the last poll after a receipt
  useEffect(() => {
    let stopped = false,
      timer: number;
    async function load() {
      try {
        const value = await reader.current();
        if (!stopped) {
          setData({ key, value });
          setFailure("");
        }
      } catch (e) {
        if (!stopped) setFailure(message(e));
      }
      if (!stopped) timer = window.setTimeout(load, interval);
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

import { ArrowRight, Cable, ChevronRight, LogOut, RefreshCw, Wallet } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { type Address, formatEther, formatUnits, keccak256 } from "viem";
import { CopyValue } from "./ConsoleNav";
import type { Snapshot, Source } from "./console";
import { DisplayNumber } from "./DisplayNumber";
import { decimal, short, useData, type useWallet } from "./network";
import { useWalletOptions, type WalletOption } from "./providers";
import { walletNetwork } from "./reader";
import { fieldnet, gasToken, liveTestnet, walletReadOnly } from "./routes";

type Connection = ReturnType<typeof useWallet>;
type WalletProps = {
  s: Source;
  w: Connection;
  close: () => void;
  explore: () => void;
  gasInterval: number;
};

// A compact, mirrored index of the actual address bytes. The full checksummed
// address stays available beside it for verification and copying.
export function Fingerprint({ address }: { address: Address }) {
  const bits = BigInt(keccak256(address));
  const ribs = Array.from({ length: 28 }, (_, index) => {
    if (!(bits & (1n << BigInt(index)))) return "";
    const x = index % 4,
      y = Math.floor(index / 4);
    const dot = (col: number) => "M" + col * 4 + " " + y * 4 + "h3v3h-3Z";
    return dot(x) + (x === 3 ? "" : dot(6 - x));
  }).join("");
  return (
    <svg className="fingerprint" viewBox="0 0 27 27" aria-hidden="true">
      <path fill="currentColor" d={ribs} />
    </svg>
  );
}

export function SignerLine({ s, w }: { s: Source; w: Connection }) {
  if (walletReadOnly || !w.address) return null;
  return (
    <div className="signer-line">
      <Fingerprint address={w.address} />
      <span>
        <b>{w.providerName}</b> {short(w.address)}
      </span>
      <span>{s.net.chain.name} · Test dUSD</span>
    </div>
  );
}

function Picker({ s, w, close, explore }: WalletProps) {
  const { options, discover } = useWalletOptions();
  const [waiting, setWaiting] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function choose(option: WalletOption | "local") {
    if (controller.current || w.pending) return;
    const request = new AbortController();
    controller.current = request;
    setWaiting(option === "local" ? "local" : option.name);
    if ((await w.connect(option, request.signal, s.d.owner)) && !walletReadOnly) close();
    controller.current = null;
    setWaiting("");
  }
  const locked = !!waiting || !!w.pending;
  return (
    <div className="provider-picker">
      {walletReadOnly ? (
        <div className="display wallet-screen">
          <div>
            <small>Access</small>
            <b>Read only</b>
          </div>
          <div>
            <small>Network</small>
            <b>Current chain</b>
          </div>
        </div>
      ) : (
        <div className="display wallet-screen">
          <div>
            <small>Network</small>
            <b>{s.net.chain.name}</b>
          </div>
          <div>
            <small>Chain ID</small>
            <b>{s.d.chainId}</b>
          </div>
          <div>
            <small>Test token</small>
            <b>dUSD</b>
          </div>
        </div>
      )}
      {liveTestnet && (
        <p>
          {fieldnet
            ? "Connect a test wallet to request TETH for gas."
            : "Use a test wallet with ETH on Base Sepolia for gas."}{" "}
          dUSD has no monetary value.
        </p>
      )}
      {walletReadOnly && (
        <p>
          View your address and native balance on the network selected in your wallet. No signatures,
          transactions or network changes.
        </p>
      )}
      <div className="row provider-heading">
        <h3>Browser wallets</h3>
        <button className="text" disabled={locked} onClick={discover}>
          <RefreshCw />
          Scan again
        </button>
      </div>
      {options.length === 0 ? (
        <div className="no-wallet" role="status">
          <Cable />
          <div>
            <b>No browser wallet detected</b>
            <p>
              {walletReadOnly || liveTestnet
                ? "Open this site in your wallet’s browser or enable a wallet extension and scan again."
                : "Enable your wallet extension, then scan again."}
            </p>
          </div>
        </div>
      ) : (
        options.map((option) => (
          <button
            key={option.id}
            className="provider-key"
            disabled={locked}
            onClick={() => choose(option)}
          >
            <span className="socket">
              <Wallet />
            </span>
            <span>
              <b>{option.name}</b>
              {option.rdns && <small>{option.rdns}</small>}
            </span>
            <ChevronRight />
          </button>
        ))
      )}
      {walletReadOnly && (
        <button className="provider-key local-key" disabled={locked} onClick={explore}>
          <span className="socket">
            <Fingerprint address={s.d.owner} />
          </span>
          <span>
            <b>Explore example vault</b>
            <small>No wallet required</small>
          </span>
          <ArrowRight />
        </button>
      )}
      {!walletReadOnly && !liveTestnet && s.net.demo && (
        <>
          <h3>Local signer</h3>
          <button
            className="provider-key local-key"
            disabled={locked}
            aria-label="Use local wallet"
            onClick={() => choose("local")}
          >
            <span className="socket">
              <Fingerprint address={s.d.owner} />
            </span>
            <span>
              <b>Use local wallet</b>
              <small>{short(s.d.owner)} · Anvil</small>
            </span>
            <ArrowRight />
          </button>
        </>
      )}
      <p className="connection-note" role="status">
        {waiting
          ? waiting === "local"
            ? "Connecting local wallet…"
            : "Confirm the connection in " + waiting + "…"
          : walletReadOnly
            ? "The example vault stays separate from your wallet."
            : liveTestnet
              ? "Your wallet may ask to add or switch networks. Connecting needs no signature."
              : "Your wallet may ask to switch networks. No signature is needed."}
      </p>
    </div>
  );
}
function NativeBalance({ w, interval }: { w: Connection; interval: number }) {
  const net = walletNetwork(w.walletChainId!);
  const gas = useData(w.nativeBalance, w.address + "/" + w.walletChainId, interval);
  const value = gas.failure ? undefined : gas.data;
  const exact =
    value === undefined
      ? undefined
      : net
        ? formatUnits(value, net.decimals) + " " + net.symbol
        : value.toString() + " base units";
  const balance =
    value === undefined
      ? "—"
      : !net
        ? value.toLocaleString("en-US")
        : value > 0n && value < 10n ** BigInt(net.decimals - 4)
          ? "<0.0001"
          : decimal(value, net.decimals, 4);
  return (
    <>
      <div className="display account-screen">
        <div>
          <small>Native balance · {net?.symbol ?? "Base units"}</small>
          {value !== undefined && balance.length <= 15 && !balance.startsWith("<") ? (
            <strong>
              <span className="sr">{balance}</span>
              <DisplayNumber value={balance} />
            </strong>
          ) : (
            <strong className="long-amount">{balance}</strong>
          )}
        </div>
        <Fingerprint address={w.address!} />
      </div>
      <div className="row wallet-reading">
        <small data-native-balance role="status">
          {exact ?? (gas.failure ? "Balance unavailable" : "Reading balance…")}
        </small>
        <button className="text" onClick={gas.refresh}>
          <RefreshCw />
          Refresh
        </button>
      </div>
    </>
  );
}
function WalletIdentity({ w, close, gasInterval }: WalletProps) {
  const net = walletNetwork(w.walletChainId!);
  return (
    <div className="account-view">
      <NativeBalance w={w} interval={gasInterval} />
      <div className="address-row">
        <span>{w.address}</span>
        <CopyValue value={w.address!} label="address" />
      </div>
      <dl>
        <div>
          <dt>Wallet</dt>
          <dd>
            {w.providerName}
            {w.source !== "local" && w.source?.rdns && <small>{w.source.rdns}</small>}
          </dd>
        </div>
        <div>
          <dt>Network</dt>
          <dd>
            {net?.network ?? "Chain ID"} · {w.walletChainId}
          </dd>
        </div>
        <div>
          <dt>Access</dt>
          <dd>Read only</dd>
        </div>
      </dl>
      <p className="connection-note">
        The example vault and its payment rules stay separate from this wallet.
      </p>
      <button
        className="full"
        onClick={() => {
          w.disconnect();
          close();
        }}
      >
        <LogOut />
        Disconnect
      </button>
    </div>
  );
}
function Account({
  s,
  w,
  m,
  close,
  address,
  gasInterval,
}: { m?: Snapshot; address: Address } & WalletProps) {
  const gas = useData(
    async () => {
      if ((await s.net.client.getChainId()) !== s.d.chainId) throw Error("Check network");
      return s.net.client.getBalance({ address });
    },
    address,
    gasInterval,
  );
  const wallet = m?.owner.toLowerCase() === address.toLowerCase() ? m : undefined;
  const balance = wallet ? decimal(wallet.wallet, 6, wallet.wallet % 10000n ? 6 : 2) : "—";
  return (
    <div className="account-view">
      <div className="display account-screen">
        <div>
          <small>Wallet · Test dUSD</small>
          {wallet && balance.length <= 15 ? (
            <strong>
              <span className="sr">{balance}</span>
              <DisplayNumber value={balance} />
            </strong>
          ) : (
            <strong className="long-amount">{balance}</strong>
          )}
        </div>
        <Fingerprint address={address} />
      </div>
      <div className="address-row">
        {liveTestnet && s.net.chain.blockExplorers ? (
          <a
            href={s.net.chain.blockExplorers.default.url + "/address/" + address}
            target="_blank"
            rel="noreferrer"
          >
            {address}
          </a>
        ) : (
          <span>{address}</span>
        )}
        <CopyValue value={address} label="address" />
      </div>
      <dl>
        <div>
          <dt>Signer</dt>
          <dd>
            {w.providerName}
            {w.source !== "local" && w.source?.rdns && <small>{w.source.rdns}</small>}
          </dd>
        </div>
        <div>
          <dt>Network</dt>
          <dd>
            {s.net.chain.name} · {s.d.chainId}
          </dd>
        </div>
        <div>
          <dt>Gas balance</dt>
          <dd>
            {gas.failure ? (
              "Unavailable"
            ) : gas.data === undefined ? (
              "Reading…"
            ) : (
              <details className="gas-amount">
                <summary data-native-balance title={formatEther(gas.data) + " " + gasToken}>
                  {gas.data > 0n && gas.data < 100000000000000n ? "<0.0001" : decimal(gas.data, 18, 4)}{" "}
                  {gasToken}
                </summary>
                <small>
                  {formatEther(gas.data)} {gasToken}
                </small>
              </details>
            )}
          </dd>
        </div>
        <div>
          <dt>Vault</dt>
          <dd>
            {wallet
              ? wallet.created
                ? decimal(wallet.balance, 6, wallet.balance % 10000n ? 6 : 2) + " dUSD"
                : "Not created"
              : "Unavailable"}
          </dd>
        </div>
      </dl>
      <button
        className="full"
        onClick={() => {
          w.disconnect();
          close();
        }}
      >
        <LogOut />
        Disconnect
      </button>
    </div>
  );
}
export function WalletPanel(props: WalletProps & { m?: Snapshot }) {
  if (walletReadOnly && props.w.address) return <WalletIdentity {...props} />;
  return props.w.address ? <Account {...props} address={props.w.address} /> : <Picker {...props} />;
}

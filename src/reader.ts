import { type Address, type EIP1193Provider, getAddress, zeroAddress } from "viem";

// Native asset metadata from viem/chains, without RPC endpoints or chain actions.
// Unknown networks use raw base units instead of assuming ETH or 18 decimals.
const networks: Record<number, readonly [network: string, symbol: string, decimals: number]> = {
  1: ["Ethereum", "ETH", 18],
  10: ["OP Mainnet", "ETH", 18],
  56: ["BNB Smart Chain", "BNB", 18],
  97: ["BNB Smart Chain Testnet", "tBNB", 18],
  100: ["Gnosis", "XDAI", 18],
  130: ["Unichain", "ETH", 18],
  137: ["Polygon", "POL", 18],
  143: ["Monad", "MON", 18],
  146: ["Sonic", "S", 18],
  250: ["Fantom", "FTM", 18],
  324: ["ZKsync Era", "ETH", 18],
  1101: ["Polygon zkEVM", "ETH", 18],
  2741: ["Abstract", "ETH", 18],
  5000: ["Mantle", "MNT", 18],
  8453: ["Base", "ETH", 18],
  10143: ["Monad Testnet", "MON", 18],
  17000: ["Holesky", "ETH", 18],
  42161: ["Arbitrum One", "ETH", 18],
  42220: ["Celo", "CELO", 18],
  43113: ["Avalanche Fuji", "AVAX", 18],
  43114: ["Avalanche", "AVAX", 18],
  59144: ["Linea Mainnet", "ETH", 18],
  80001: ["Polygon Mumbai", "MATIC", 18],
  80002: ["Polygon Amoy", "POL", 18],
  80094: ["Berachain", "BERA", 18],
  81457: ["Blast", "ETH", 18],
  84532: ["Base Sepolia", "ETH", 18],
  421614: ["Arbitrum Sepolia", "ETH", 18],
  534352: ["Scroll", "ETH", 18],
  560048: ["Hoodi", "ETH", 18],
  7777777: ["Zora", "ETH", 18],
  11155111: ["Sepolia", "ETH", 18],
  11155420: ["OP Sepolia", "ETH", 18],
};
export function walletNetwork(id: number) {
  const meta = networks[id];
  return meta ? { network: meta[0], symbol: meta[1], decimals: meta[2] } : undefined;
}
function quantity(value: string) {
  if (typeof value !== "string" || !/^0x[0-9a-f]{1,64}$/i.test(value))
    throw Error("The wallet returned an invalid quantity.");
  return BigInt(value);
}

export async function identity(provider: EIP1193Provider) {
  const [[account], id] = await Promise.all([
    provider.request({ method: "eth_accounts" }),
    provider.request({ method: "eth_chainId" }),
  ]);
  if (!account || account === zeroAddress) throw Error("No active wallet account.");
  const chainId = Number(quantity(id));
  if (!Number.isSafeInteger(chainId) || !chainId) throw Error("Unsupported wallet chain ID.");
  return { chainId, address: getAddress(account) };
}
export async function readAccount(provider: EIP1193Provider, signal: AbortSignal) {
  const [selected] = await provider.request({ method: "eth_requestAccounts" });
  signal.throwIfAborted();
  const current = await identity(provider);
  signal.throwIfAborted();
  if (!selected || getAddress(selected) !== current.address)
    throw Error("Wallet account changed. Connect again.");
  return current;
}
export async function readBalance(provider: EIP1193Provider, address: Address) {
  return quantity(await provider.request({ method: "eth_getBalance", params: [address, "latest"] }));
}

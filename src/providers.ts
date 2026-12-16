import { useCallback, useEffect, useState } from "react";
import type { EIP1193Provider } from "viem";

export interface WalletOption {
  id: string;
  name: string;
  rdns?: string;
  provider: EIP1193Provider;
}

function isProvider(provider?: Partial<EIP1193Provider>): provider is EIP1193Provider {
  return (
    typeof provider?.request === "function" &&
    typeof provider.on === "function" &&
    typeof provider.removeListener === "function"
  );
}

// Treat extension metadata as an unverified label. Never load the advertised image,
// create links from rdns or route requests by the wallet's name.
function readOption(event: Event): WalletOption | null {
  try {
    const { info, provider } = (event as CustomEvent).detail;
    if (!isProvider(provider) || typeof info?.uuid !== "string" || typeof info.name !== "string")
      return null;
    const id = info.uuid.toLowerCase();
    if (!/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(id)) return null;
    const name = info.name
      .replace(/[\p{Cc}\p{Cf}]/gu, "")
      .trim()
      .slice(0, 64);
    if (!name) return null;
    const rdns =
      typeof info.rdns === "string" && /^[\w.-]{1,80}$/.test(info.rdns) ? info.rdns : undefined;
    return { id, name, rdns, provider };
  } catch {
    return null;
  }
}

export function useWalletOptions() {
  const [announced, setAnnounced] = useState<WalletOption[]>([]);
  const [legacy, setLegacy] = useState<WalletOption>();
  const fallback = useCallback(() => {
    try {
      const provider = window.ethereum;
      setLegacy(isProvider(provider) ? { id: "injected", name: "Browser wallet", provider } : undefined);
    } catch {
      setLegacy(undefined);
    }
  }, []);
  const discover = useCallback(() => {
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    fallback();
  }, [fallback]);
  useEffect(() => {
    function receive(event: Event) {
      const option = readOption(event);
      if (!option) return;
      setAnnounced((current) =>
        current.some((item) => item.id === option.id || item.provider === option.provider)
          ? current
          : [...current, option],
      );
    }
    window.addEventListener("eip6963:announceProvider", receive);
    window.addEventListener("ethereum#initialized", fallback);
    discover();
    return () => {
      window.removeEventListener("eip6963:announceProvider", receive);
      window.removeEventListener("ethereum#initialized", fallback);
    };
  }, [discover, fallback]);
  return { options: announced.length ? announced : legacy ? [legacy] : [], discover };
}

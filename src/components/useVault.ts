"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { Address } from "viem";
import { getConnection, watchConnection } from "wagmi/actions";
import { wagmiConfig } from "@/lib/chain";
import { createReadGuard } from "@/lib/readGuard";
import { VAULT_ADDRESS, readVault, type VaultSnapshot } from "@/lib/vault";

const REFRESH_MS = 10_000;

export const useWalletAddress = () =>
  useSyncExternalStore(
    (listener) => watchConnection(wagmiConfig, { onChange: listener }),
    () => getConnection(wagmiConfig).address,
    () => undefined,
  );

/**
 * Reads the Vault every ten seconds while the tab is visible. Keeps the last good reading if a refresh fails. Reads
 * always go to the testnet, whatever chain the wallet is on, so only the account can change under a read.
 */
export function useVault(account?: Address) {
  const key = account ?? "";
  const [reading, setReading] = useState<{ key: string; data: VaultSnapshot } | null>(null);
  const [failed, setFailed] = useState(false);
  const [guard] = useState(createReadGuard);
  const refresh = useCallback(async () => {
    if (!VAULT_ADDRESS) return;
    const mayShow = guard.begin(key);
    try {
      const data = await readVault(VAULT_ADDRESS, account);
      if (!mayShow()) return;
      setReading({ key, data });
      setFailed(false);
    } catch {
      if (mayShow()) setFailed(true);
    }
  }, [account, guard, key]);
  useEffect(() => {
    guard.activate(key);
    const tick = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, REFRESH_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [guard, key, refresh]);
  return { data: reading?.key === key ? reading.data : null, failed, refresh };
}

"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { Address } from "viem";
import { getConnection, watchConnection } from "wagmi/actions";
import { wagmiConfig } from "@/lib/chain";
import { VAULT_ADDRESS, readVault, type VaultSnapshot } from "@/lib/vault";

const REFRESH_MS = 10_000;

export const useWalletAddress = () =>
  useSyncExternalStore(
    (listener) => watchConnection(wagmiConfig, { onChange: listener }),
    () => getConnection(wagmiConfig).address,
    () => undefined,
  );

/** Reads the Vault every ten seconds while the tab is visible. Keeps the last good reading if a refresh fails. */
export function useVault(account?: Address) {
  const key = account ?? "";
  const [reading, setReading] = useState<{ key: string; data: VaultSnapshot } | null>(null);
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(async () => {
    if (!VAULT_ADDRESS) return;
    try {
      const data = await readVault(VAULT_ADDRESS, account);
      setReading({ key, data });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [account, key]);
  useEffect(() => {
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
  }, [refresh]);
  return { data: reading?.key === key ? reading.data : null, failed, refresh };
}

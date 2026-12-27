"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { Address } from "viem";
import { getConnection, watchConnection } from "wagmi/actions";
import { VAULT_ADDRESS } from "@/config/network";
import { wagmiConfig } from "@/lib/chain";
import type { OffersAnswer } from "@/lib/offers";
import { createReadGuard } from "@/lib/readGuard";
import { readVault } from "@/lib/vault";
import { readUsdg } from "@/lib/wallet";

export const useWalletAddress = () =>
  useSyncExternalStore(
    (listener) => watchConnection(wagmiConfig, { onChange: listener }),
    () => getConnection(wagmiConfig).address,
    () => undefined,
  );

/**
 * Repeats a read while the tab is visible. Keeps the last good reading if a refresh fails. `read` must keep its
 * identity between renders, and `key` must change whenever it reads something else. A null `read` does nothing.
 */
export function useLive<T>(read: (() => Promise<T>) | null, key: string, everyMs: number) {
  const [reading, setReading] = useState<{ key: string; data: T } | null>(null);
  const [failed, setFailed] = useState(false);
  const [guard] = useState(createReadGuard);
  const refresh = useCallback(async () => {
    if (!read) return;
    const mayShow = guard.begin(key);
    try {
      const data = await read();
      if (!mayShow()) return;
      setReading({ key, data });
      setFailed(false);
    } catch {
      if (mayShow()) setFailed(true);
    }
  }, [read, guard, key]);
  useEffect(() => {
    guard.activate(key);
    const tick = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, everyMs);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [guard, key, refresh, everyMs]);
  return { data: reading?.key === key ? reading.data : null, failed, refresh };
}

/** Reads always go to Robinhood Chain, whatever network the wallet is on, so only the account can change under one. */
export function useVault(account?: Address) {
  const read = useCallback(() => readVault(VAULT_ADDRESS!, account), [account]);
  return useLive(VAULT_ADDRESS ? read : null, account ?? "", 10_000);
}

export function useUsdg(account?: Address) {
  const read = useCallback(() => readUsdg(account!), [account]);
  return useLive(account ? read : null, account ?? "", 15_000);
}

async function fetchOffers(): Promise<OffersAnswer> {
  const answer = await fetch("/api/v1/gpu/offers");
  const body = (await answer.json().catch(() => null)) as OffersAnswer | null;
  if (!body || !Array.isArray(body.offers) || !Array.isArray(body.errors)) throw new Error("No offers");
  return body;
}

export const useOffers = () => useLive(fetchOffers, "offers", 30_000);

"use client";

import { useSyncExternalStore } from "react";
import type { Address, Hex } from "viem";
import { SITE } from "@/config/site";
import type { ProviderId } from "@/config/network";
import type { CreditSymbol } from "@/data/credits";

/**
 * The rentals a wallet started from this browser. Texel and LATENS open a rental to whoever holds its id or token, so
 * those stay on this device and are sent only to the provider.
 */
export interface SavedRental {
  key: string;
  wallet: Address;
  provider: ProviderId;
  sku: CreditSymbol;
  gpuModel: string;
  minutes: number;
  /** USDG in base units, as text. */
  paid: string;
  createdAt: number;
  /** Empty until the provider confirms the rental. */
  id: string;
  token: string;
  /** LATENS only: what is needed to finish or refund a rental that was paid but not confirmed. */
  payment?: { hash: Hex; leaseId: Hex; quoteId: string; order: string };
  refund?: Hex;
}

const KEY = `${SITE.slug}:rentals`;
const NONE: readonly SavedRental[] = [];
const listeners = new Set<() => void>();
let cachedText: string | null = null;
let cached: readonly SavedRental[] = NONE;

const isSaved = (value: unknown): value is SavedRental => {
  const item = value as SavedRental | null;
  return typeof item?.key === "string" && typeof item.wallet === "string" && (item.provider === "texel" || item.provider === "latens") && typeof item.createdAt === "number" && typeof item.paid === "string" && typeof item.id === "string" && typeof item.token === "string";
};

function read(): readonly SavedRental[] {
  let text: string | null = null;
  try {
    text = window.localStorage.getItem(KEY);
  } catch {
    return cached;
  }
  if (text === cachedText) return cached;
  cachedText = text;
  try {
    const value: unknown = JSON.parse(text ?? "[]");
    cached = Array.isArray(value) ? value.filter(isSaved) : NONE;
  } catch {
    cached = NONE;
  }
  return cached;
}

/** Adds a rental, or replaces the one with the same key. Returns false when the browser would not store it. */
export function saveRental(rental: SavedRental): boolean {
  const next = [rental, ...read().filter(({ key }) => key !== rental.key)];
  cached = next;
  let stored = true;
  try {
    cachedText = JSON.stringify(next);
    window.localStorage.setItem(KEY, cachedText);
  } catch {
    stored = false;
  }
  listeners.forEach((listener) => listener());
  return stored;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export const useRentals = () => useSyncExternalStore(subscribe, read, () => NONE);

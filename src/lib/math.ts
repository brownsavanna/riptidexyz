import type { Pool, Vault } from "./types";

export const VAULT_FEE = 0.0025;
export const POOL_FEE = 0.0005;
export const DEPOSIT_RATE = 0.2;

const UNIT = 1_000_000;
/** Absorbs floating point noise so that, for example, 0.29 * 1e6 does not lose a unit when rounded down. */
const NOISE = 1e-4;

/** Amounts paid out round down and amounts charged round up, to six decimals, so rounding never drains a reserve. */
export const roundDown = (value: number) => Math.floor(value * UNIT + NOISE) / UNIT;
export const roundUp = (value: number) => Math.ceil(value * UNIT - NOISE) / UNIT;

export interface Quote {
  out: number;
  fee: number;
}

/** backing = USDG reserve / credits in supply. With no credits in supply, the starting price applies. */
export function backing(vault: Pick<Vault, "reserve" | "supply" | "startingPrice">): number {
  return vault.supply > 0 ? vault.reserve / vault.supply : vault.startingPrice;
}

/** credits out = USDG in * (1 - 0.0025) / backing */
export function quoteMint(vault: Vault, usdgIn: number): Quote {
  const fee = roundUp(usdgIn * VAULT_FEE);
  return { out: roundDown((usdgIn - fee) / backing(vault)), fee };
}

/** USDG out = credits * backing * (1 - 0.0025) */
export function quoteRedeem(vault: Vault, creditsIn: number): Quote {
  const gross = creditsIn * backing(vault);
  const fee = roundUp(gross * VAULT_FEE);
  return { out: Math.max(0, roundDown(gross - fee)), fee };
}

/** Credits that must be redeemed at the Vault to receive at least `usdgOut`. */
export function creditsNeededFor(vault: Vault, usdgOut: number): number {
  let credits = roundUp(usdgOut / (backing(vault) * (1 - VAULT_FEE)));
  while (quoteRedeem(vault, credits).out < usdgOut) credits = roundUp(credits + 1 / UNIT);
  return credits;
}

export function poolPrice(pool: Pool): number {
  return (pool.usdg + pool.virtualUsdg) / (pool.credits + pool.virtualCredits);
}

/** Swap USDG for credits. Returns null when the pool cannot fill the order. */
export function quotePoolBuy(pool: Pool | null, usdgIn: number): Quote | null {
  if (!pool || usdgIn <= 0) return null;
  const fee = roundUp(usdgIn * POOL_FEE);
  const net = usdgIn - fee;
  const out = roundDown(((pool.credits + pool.virtualCredits) * net) / (pool.usdg + pool.virtualUsdg + net));
  return out > 0 && out <= pool.credits ? { out, fee } : null;
}

/** Swap credits for USDG. The fee is taken in credits and reported in USDG at the pool price. */
export function quotePoolSell(pool: Pool | null, creditsIn: number): Quote | null {
  if (!pool || creditsIn <= 0) return null;
  const feeCredits = creditsIn * POOL_FEE;
  const net = creditsIn - feeCredits;
  const out = roundDown(((pool.usdg + pool.virtualUsdg) * net) / (pool.credits + pool.virtualCredits + net));
  return out > 0 && out <= pool.usdg ? { out, fee: roundUp(feeCredits * poolPrice(pool)) } : null;
}

export const minimumReceived = (out: number, slippagePct: number) => roundDown(out * (1 - slippagePct / 100));

export const gpuMinutesPerCredit = (creditBacking: number, pricePerHour: number) => (creditBacking / pricePerHour) * 60;

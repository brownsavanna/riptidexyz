import type { ActivityTotals } from "./totals";

export const CREDIT_SYMBOLS = ["SURGE", "CREST", "SWELL", "EDDY", "DRIFT"] as const;
export type CreditSymbol = (typeof CREDIT_SYMBOLS)[number];

export interface CreditInfo {
  symbol: CreditSymbol;
  gpu: string;
  memory: string;
  goodFor: string;
}

/**
 * A Uniswap v3 style position. `usdg` and `credits` are the tokens really in the pool. The virtual amounts model
 * concentrated liquidity: they flatten the price curve but can never be paid out.
 */
export interface Pool {
  usdg: number;
  credits: number;
  virtualUsdg: number;
  virtualCredits: number;
}

export interface Vault {
  reserve: number;
  supply: number;
  startingPrice: number;
  feesAccrued: number;
  feesCollected: number;
  pool: Pool | null;
}

export interface Operator {
  id: string;
  name: string;
  region: string;
  uptimePct: number;
  startMinutes: number;
  /** USDG per GPU hour. A missing entry means this operator does not offer that GPU. */
  pricePerHour: Partial<Record<CreditSymbol, number>>;
}

export type AccessMethod = "jupyter" | "ssh";
export type PaymentMethod = "credits" | "usdg";
export type RentalStatus = "paid" | "starting" | "running" | "ended" | "refunded";

export interface Settlement {
  buyer: number;
  operator: number;
  reason: "completed" | "ended-early" | "failed-health-check" | "failed-while-running" | "reservation-cancelled" | "reservation-expired";
}

export interface Rental {
  id: string;
  credit: CreditSymbol;
  operatorId: string;
  hours: number;
  pricePerHour: number;
  rentalPrice: number;
  reservationFee: number;
  deposit: number;
  paidWith: PaymentMethod;
  creditsSpent: number;
  access: AccessMethod;
  status: RentalStatus;
  createdAt: number;
  /** Set while a reservation waits to be used. */
  reservedUntil: number | null;
  /** When the paid order moves on to the GPU health check. */
  startsAt: number | null;
  /** When the health check finishes and access is handed over. */
  readyAt: number | null;
  endsAt: number | null;
  /** Result the next health check will report. */
  healthy: boolean;
  /** Fixed when a fault begins, so time after the fault is never charged. */
  failedAt: number | null;
  settlement: Settlement | null;
}

export const ACTIVITY_TYPES = ["mint", "redeem", "swap", "rent", "refund", "seed"] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export interface Activity {
  id: string;
  type: ActivityType;
  credit: CreditSymbol;
  usdg: number;
  credits: number | null;
  detail: string;
  at: number;
  mine: boolean;
}

export interface AppState {
  version: number;
  vaults: Record<CreditSymbol, Vault>;
  balances: { usdg: number; credits: Record<CreditSymbol, number> };
  rentals: Rental[];
  /** The most recent entries only. */
  activity: Activity[];
  /** Counts and sums of every entry ever added, including those no longer in the list. */
  totals: ActivityTotals;
  nextId: number;
}

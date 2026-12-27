/**
 * SAMPLE DATA. Every price, operator, balance and event shown in the app comes from this one file.
 * Nothing here is a real quote, partner, user or contract. Replace these exports to connect real services.
 */
import { SITE } from "@/config/site";
import { totalsOf } from "@/lib/totals";
import type { Activity, AppState, CreditInfo, CreditSymbol, Operator, Rental, Vault } from "@/lib/types";

export const STATE_VERSION = 1;

export const CREDITS: Record<CreditSymbol, CreditInfo> = {
  SURGE: { symbol: "SURGE", gpu: "H100", memory: "80 GB", goodFor: "Training and serving large models" },
  CREST: { symbol: "CREST", gpu: "H200", memory: "141 GB", goodFor: "Large models that need more memory" },
  SWELL: { symbol: "SWELL", gpu: "B200", memory: "180 GB", goodFor: "The heaviest training jobs" },
  EDDY: { symbol: "EDDY", gpu: "A100", memory: "80 GB", goodFor: "Fine-tuning and research" },
  DRIFT: { symbol: "DRIFT", gpu: "L40S", memory: "48 GB", goodFor: "Image work and smaller models" },
};

export const OPERATORS: Operator[] = [
  {
    id: "sample-operator-a",
    name: "Sample Operator A",
    region: "US East",
    uptimePct: 99.95,
    startMinutes: 3,
    pricePerHour: { SURGE: 2.6, CREST: 3.6, SWELL: 5.4, EDDY: 1.45, DRIFT: 0.95 },
  },
  {
    id: "sample-operator-b",
    name: "Sample Operator B",
    region: "EU West",
    uptimePct: 99.8,
    startMinutes: 2,
    pricePerHour: { SURGE: 2.4, CREST: 3.3, EDDY: 1.3, DRIFT: 0.86 },
  },
  {
    id: "sample-operator-c",
    name: "Sample Operator C",
    region: "US West",
    uptimePct: 99.4,
    startMinutes: 6,
    pricePerHour: { SURGE: 2.2, SWELL: 4.8, EDDY: 1.15, DRIFT: 0.74 },
  },
];

/** Daily change shape for the 30-day chart, oldest first, as a multiple of today's price. The last value is today. */
const PRICE_SHAPES: Record<CreditSymbol, number[]> = {
  SURGE: [1.09, 1.1, 1.085, 1.08, 1.092, 1.075, 1.06, 1.066, 1.071, 1.05, 1.042, 1.048, 1.03, 1.034, 1.045, 1.038, 1.02, 1.012, 1.018, 1.027, 1.015, 1.004, 0.996, 1.003, 1.011, 0.998, 0.99, 0.994, 1.005, 1.002, 1],
  CREST: [1.12, 1.115, 1.121, 1.1, 1.094, 1.098, 1.08, 1.071, 1.075, 1.082, 1.066, 1.054, 1.058, 1.044, 1.036, 1.04, 1.047, 1.031, 1.022, 1.026, 1.018, 1.009, 1.014, 1.02, 1.007, 1.001, 1.006, 0.997, 0.993, 0.998, 1],
  SWELL: [0.93, 0.934, 0.942, 0.938, 0.946, 0.955, 0.951, 0.947, 0.958, 0.966, 0.972, 0.967, 0.961, 0.97, 0.979, 0.985, 0.981, 0.976, 0.984, 0.992, 1.001, 1.008, 1.003, 0.996, 0.99, 0.995, 1.004, 1.01, 1.006, 1.002, 1],
  EDDY: [1.04, 1.044, 1.037, 1.031, 1.035, 1.041, 1.03, 1.024, 1.019, 1.026, 1.032, 1.022, 1.015, 1.011, 1.018, 1.021, 1.012, 1.006, 1.002, 1.009, 1.014, 1.007, 1.001, 0.996, 1.002, 1.006, 1.003, 0.998, 0.995, 0.999, 1],
  DRIFT: [0.97, 0.966, 0.973, 0.981, 0.978, 0.972, 0.98, 0.988, 0.994, 0.987, 0.982, 0.989, 0.997, 1.004, 1.01, 1.003, 0.996, 0.991, 0.998, 1.006, 1.012, 1.018, 1.011, 1.005, 0.999, 1.003, 1.009, 1.013, 1.006, 1.001, 1],
};

/** Today's rental price: the average of the sample operators that offer the GPU. */
export function averageRentalPrice(credit: CreditSymbol): number {
  const prices = OPERATORS.flatMap((operator) => operator.pricePerHour[credit] ?? []);
  return prices.reduce((sum, price) => sum + price, 0) / prices.length;
}

export function rentalPriceHistory(credit: CreditSymbol): number[] {
  const today = averageRentalPrice(credit);
  return PRICE_SHAPES[credit].map((multiple) => multiple * today);
}

/** Reservation fee as a share of the rental price. A sample value: the real fee has not been decided. */
export const RESERVATION_FEE_RATE = 0.02;
export const RESERVATION_MINUTES = 30;
export const MAX_RENTAL_HOURS = 168;
/** Collected fees needed before anyone can add them to a credit's pool. A sample value. */
export const SEED_THRESHOLD = 250;
/** How strongly a new pool's liquidity is concentrated around the current price. */
export const POOL_CONCENTRATION = 25;
/** The prototype speeds up operator start times so the whole flow can be watched. */
export const DEMO_TIMING = { actionMs: 700, paidMs: 1_500, healthCheckMs: 3_500 };
/** A running GPU is checked this often. A failure is refunded from escrow at the next check, without a request. */
export const AUTO_REFUND_MS = 60_000;
export const EXPIRY_ALERT_MINUTES = 30;

export const SAMPLE_SSH_KEY = `ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAISAMPLEKEYFORPROTOTYPEUSEONLY0000000000 sample@${SITE.slug}`;
export const SAMPLE_ACCOUNT_LABEL = "Sample account";
/** The .invalid domain can never resolve, so these details cannot reach a real machine. */
export const SAMPLE_ACCESS = {
  sshHost: "sample-gpu.invalid",
  sshPort: 22022,
  sshUser: SITE.slug,
  jupyterUrl: "https://sample-notebook.invalid/lab",
};

/** PLACEHOLDERS. No contract is deployed, so every address is the zero address on purpose. */
const PLACEHOLDER_ADDRESS = "0x0000000000000000000000000000000000000000" as const;
export const PLACEHOLDER_CONTRACTS = [
  { name: "Test USDG", purpose: "Test stablecoin that backs each credit", address: PLACEHOLDER_ADDRESS },
  { name: "Credit Vault", purpose: "Holds the five reserves, creates and redeems credits", address: PLACEHOLDER_ADDRESS },
  { name: "Rental Escrow", purpose: "Holds rental payments and operator deposits", address: PLACEHOLDER_ADDRESS },
  { name: "Uniswap v3 Router", purpose: "Swaps credits and USDG in the pools", address: PLACEHOLDER_ADDRESS },
] as const;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

function vault(reserve: number, supply: number, feesAccrued: number, feesCollected: number, poolUsdg: number, premium: number): Vault {
  const price = reserve / supply;
  const poolCredits = poolUsdg / price;
  const depth = POOL_CONCENTRATION - 1;
  return {
    reserve,
    supply,
    startingPrice: price,
    feesAccrued,
    feesCollected,
    pool:
      poolUsdg > 0
        ? { usdg: poolUsdg, credits: poolCredits, virtualUsdg: poolUsdg * depth * premium, virtualCredits: poolCredits * depth }
        : null,
  };
}

function rental(values: Partial<Rental> & Pick<Rental, "id" | "credit" | "operatorId" | "hours" | "status" | "createdAt">): Rental {
  const operator = OPERATORS.find((candidate) => candidate.id === values.operatorId);
  const pricePerHour = operator?.pricePerHour[values.credit] ?? 0;
  const rentalPrice = Number((pricePerHour * values.hours).toFixed(6));
  return {
    pricePerHour,
    rentalPrice,
    reservationFee: Number((rentalPrice * RESERVATION_FEE_RATE).toFixed(6)),
    deposit: Number((rentalPrice * 0.2).toFixed(6)),
    paidWith: "usdg",
    creditsSpent: 0,
    access: "ssh",
    reservedUntil: null,
    startsAt: null,
    readyAt: null,
    endsAt: null,
    healthy: true,
    failedAt: null,
    settlement: null,
    ...values,
  };
}

export function createSampleState(now: number): AppState {
  const event = (index: number, minutesAgo: number, values: Omit<Activity, "id" | "at" | "mine">): Activity => ({
    id: `sample-${index}`,
    at: now - minutesAgo * MINUTE,
    mine: false,
    ...values,
  });

  const activity: Activity[] = [
    event(1, 4, { type: "mint", credit: "SURGE", usdg: 250, credits: 101.371951, detail: "Bought at the Vault" }),
    event(2, 11, { type: "swap", credit: "CREST", usdg: 84.2, credits: 25, detail: "Sold on Uniswap v3" }),
    event(3, 19, { type: "rent", credit: "EDDY", usdg: 4.692, credits: null, detail: "A100 for 4 hours" }),
    event(4, 37, { type: "redeem", credit: "DRIFT", usdg: 84.7955, credits: 100, detail: "Redeemed at the Vault" }),
    event(5, 58, { type: "refund", credit: "SURGE", usdg: 5.368, credits: null, detail: "GPU did not pass its health check" }),
    event(6, 96, { type: "seed", credit: "EDDY", usdg: 251.6, credits: null, detail: "Fees added to the pool" }),
    event(7, 142, { type: "mint", credit: "SWELL", usdg: 400, credits: 78.316115, detail: "Bought at the Vault" }),
    event(8, 205, { type: "swap", credit: "SURGE", usdg: 60, credits: 24.36, detail: "Bought on Uniswap v3" }),
  ];

  return {
    version: STATE_VERSION,
    vaults: {
      SURGE: vault(184_500, 75_000, 312.4, 1_140.2, 42_000, 1),
      CREST: vault(141_120, 42_000, 148.75, 720.5, 30_000, 0.9985),
      SWELL: vault(96_800, 19_000, 268.1, 268.1, 0, 1),
      EDDY: vault(58_080, 44_000, 61.2, 402.9, 18_000, 1.001),
      DRIFT: vault(31_878, 37_500, 22.35, 188.6, 9_500, 1),
    },
    balances: { usdg: 2_500, credits: { SURGE: 120, CREST: 40, SWELL: 0, EDDY: 85, DRIFT: 200 } },
    rentals: [
      rental({ id: "R-1004", credit: "SURGE", operatorId: "sample-operator-a", hours: 4, status: "running", access: "jupyter", createdAt: now - 3 * HOUR - 42 * MINUTE, readyAt: now - 3 * HOUR - 38 * MINUTE, endsAt: now + 22 * MINUTE }),
      rental({ id: "R-1003", credit: "EDDY", operatorId: "sample-operator-c", hours: 8, status: "running", createdAt: now - 2 * HOUR - 6 * MINUTE, readyAt: now - 2 * HOUR, endsAt: now + 6 * HOUR, healthy: false, failedAt: now }),
      rental({ id: "R-1002", credit: "DRIFT", operatorId: "sample-operator-b", hours: 2, status: "ended", createdAt: now - 27 * HOUR, readyAt: now - 27 * HOUR, endsAt: now - 25 * HOUR, settlement: { buyer: 0, operator: 2.0984, reason: "completed" } }),
    ],
    activity,
    totals: totalsOf(activity),
    nextId: 1005,
  };
}

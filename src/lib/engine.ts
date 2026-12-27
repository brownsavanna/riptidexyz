import {
  AUTO_REFUND_MS,
  CREDITS,
  DEMO_TIMING,
  MAX_RENTAL_HOURS,
  OPERATORS,
  POOL_CONCENTRATION,
  RESERVATION_FEE_RATE,
  RESERVATION_MINUTES,
  SEED_THRESHOLD,
} from "@/data/mockData";
import {
  DEPOSIT_RATE,
  backing,
  creditsNeededFor,
  minimumReceived,
  quoteMint,
  quotePoolBuy,
  quotePoolSell,
  quoteRedeem,
  roundDown,
  roundUp,
  type Quote,
} from "./math";
import { addToTotals } from "./totals";
import type { AccessMethod, Activity, AppState, CreditSymbol, Operator, PaymentMethod, Rental, Settlement, Vault } from "./types";

/** A problem the person can understand and fix. The message is shown as written. */
export class FlowError extends Error {}

/** How many entries the activity list keeps. The totals count every entry. */
export const ACTIVITY_LIMIT = 200;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export type Side = "buy" | "sell";
export type Route = "vault" | "uniswap";

export interface TradeQuote {
  vault: Quote;
  uniswap: Quote | null;
  best: Route;
  out: number;
  minimum: number;
}

export function quoteTrade(vault: Vault, side: Side, amount: number, slippagePct: number): TradeQuote {
  const atVault = side === "buy" ? quoteMint(vault, amount) : quoteRedeem(vault, amount);
  const atPool = side === "buy" ? quotePoolBuy(vault.pool, amount) : quotePoolSell(vault.pool, amount);
  const best: Route = atPool && atPool.out > atVault.out ? "uniswap" : "vault";
  const out = best === "uniswap" && atPool ? atPool.out : atVault.out;
  return { vault: atVault, uniswap: atPool, best, out, minimum: minimumReceived(out, slippagePct) };
}

function log(state: AppState, entry: Omit<Activity, "id" | "mine">): AppState {
  const activity = [{ ...entry, id: `A-${state.nextId}`, mine: true }, ...state.activity].slice(0, ACTIVITY_LIMIT);
  return { ...state, activity, totals: addToTotals(state.totals, entry), nextId: state.nextId + 1 };
}

const withVault = (state: AppState, credit: CreditSymbol, vault: Vault): AppState => ({
  ...state,
  vaults: { ...state.vaults, [credit]: vault },
});

function withBalance(state: AppState, usdgChange: number, credit?: CreditSymbol, creditChange = 0): AppState {
  const credits = { ...state.balances.credits };
  if (credit) credits[credit] = Math.max(0, roundDown(credits[credit] + creditChange));
  return { ...state, balances: { usdg: Math.max(0, roundDown(state.balances.usdg + usdgChange)), credits } };
}

function redeemAtVault(state: AppState, credit: CreditSymbol, credits: number, quote: Quote): AppState {
  const vault = state.vaults[credit];
  return withVault(state, credit, {
    ...vault,
    startingPrice: backing(vault),
    reserve: Math.max(0, roundUp(vault.reserve - quote.out - quote.fee)),
    supply: Math.max(0, roundDown(vault.supply - credits)),
    feesAccrued: roundDown(vault.feesAccrued + quote.fee),
    feesCollected: roundDown(vault.feesCollected + quote.fee),
  });
}

export interface TradeInput {
  side: Side;
  credit: CreditSymbol;
  amount: number;
  slippagePct: number;
  /** The minimum the person was shown. The trade stops if it can no longer be met. */
  minimum: number;
}

export function trade(state: AppState, input: TradeInput, now: number): { state: AppState; out: number; route: Route } {
  const { side, credit, amount } = input;
  const vault = state.vaults[credit];
  if (!Number.isFinite(amount) || amount <= 0) throw new FlowError("Enter an amount above zero.");
  if (side === "buy" && amount > state.balances.usdg) throw new FlowError("You do not have enough USDG. Enter a smaller amount.");
  if (side === "sell" && amount > state.balances.credits[credit]) {
    throw new FlowError(`You do not have enough ${credit}. Enter a smaller amount.`);
  }
  const quote = quoteTrade(vault, side, amount, input.slippagePct);
  if (quote.out <= 0) throw new FlowError("That amount is too small to trade.");
  if (quote.out < input.minimum) {
    throw new FlowError("The price moved past your slippage limit, so nothing was traded. Check the new quote and try again.");
  }

  let next = state;
  if (quote.best === "vault" && side === "buy") {
    next = withVault(next, credit, {
      ...vault,
      reserve: roundDown(vault.reserve + amount - quote.vault.fee),
      supply: roundDown(vault.supply + quote.out),
      feesAccrued: roundDown(vault.feesAccrued + quote.vault.fee),
      feesCollected: roundDown(vault.feesCollected + quote.vault.fee),
    });
  } else if (quote.best === "vault") {
    next = redeemAtVault(next, credit, amount, quote.vault);
  } else if (vault.pool) {
    const pool = vault.pool;
    next = withVault(next, credit, {
      ...vault,
      pool:
        side === "buy"
          ? { ...pool, usdg: roundDown(pool.usdg + amount), credits: roundDown(pool.credits - quote.out) }
          : { ...pool, usdg: roundDown(pool.usdg - quote.out), credits: roundDown(pool.credits + amount) },
    });
  }

  next = side === "buy" ? withBalance(next, -amount, credit, quote.out) : withBalance(next, quote.out, credit, -amount);
  const verb = side === "buy" ? "Bought" : quote.best === "vault" ? "Redeemed" : "Sold";
  next = log(next, {
    type: quote.best === "uniswap" ? "swap" : side === "buy" ? "mint" : "redeem",
    credit,
    usdg: side === "buy" ? amount : quote.out,
    credits: side === "buy" ? quote.out : amount,
    detail: `${verb} ${quote.best === "vault" ? "at the Vault" : "on Uniswap v3"}`,
    at: now,
  });
  return { state: next, out: quote.out, route: quote.best };
}

export interface RentalPrice {
  pricePerHour: number;
  rentalPrice: number;
  reservationFee: number;
  deposit: number;
  total: number;
  creditsNeeded: number;
}

export function priceRental(vault: Vault, operator: Operator, credit: CreditSymbol, hours: number): RentalPrice | null {
  const pricePerHour = operator.pricePerHour[credit];
  if (pricePerHour === undefined) return null;
  const rentalPrice = roundUp(pricePerHour * hours);
  const reservationFee = roundUp(rentalPrice * RESERVATION_FEE_RATE);
  const total = roundUp(rentalPrice + reservationFee);
  return {
    pricePerHour,
    rentalPrice,
    reservationFee,
    deposit: roundUp(rentalPrice * DEPOSIT_RATE),
    total,
    creditsNeeded: creditsNeededFor(vault, total),
  };
}

/** The most whole hours a credit balance can pay for with one operator. */
export function hoursForCredits(vault: Vault, operator: Operator, credit: CreditSymbol, balance: number): number {
  let affordable = 0;
  let tooMany = MAX_RENTAL_HOURS + 1;
  while (tooMany - affordable > 1) {
    const middle = Math.floor((affordable + tooMany) / 2);
    const price = priceRental(vault, operator, credit, middle);
    if (price && price.creditsNeeded <= balance) affordable = middle;
    else tooMany = middle;
  }
  return affordable;
}

/** Returns a plain-English problem with an SSH public key, or null when it looks right. */
export function sshKeyProblem(key: string): string | null {
  const value = key.trim();
  if (!value) return "Paste your SSH public key, or choose Jupyter instead.";
  if (/PRIVATE KEY/i.test(value)) return "That is a private key. Never share it. Paste the public key, which ends in .pub.";
  if (!/^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(256|384|521)) [A-Za-z0-9+/]{40,}={0,3}( [^\r\n]*)?$/.test(value)) {
    return "That does not look like a public key. It should be one line that starts with ssh-ed25519 or ssh-rsa.";
  }
  return null;
}

export interface LaunchInput {
  /** Defaults to the next order number. */
  id?: string;
  credit: CreditSymbol;
  operatorId: string;
  hours: number;
  access: AccessMethod;
  sshKey: string;
  payWith: PaymentMethod;
  /** "later" holds the GPU for a short time without starting it. */
  start: "now" | "later";
  /** Prototype only: decides the result of the health check. */
  healthy: boolean;
  /** The most the person agreed to pay, in the currency they chose. */
  maxPayment: number;
}

export function launch(state: AppState, input: LaunchInput, now: number): { state: AppState; rental: Rental } {
  const { credit, hours, payWith } = input;
  const operator = OPERATORS.find((candidate) => candidate.id === input.operatorId);
  if (!Number.isInteger(hours) || hours < 1 || hours > MAX_RENTAL_HOURS) {
    throw new FlowError(`Choose a whole number of hours from 1 to ${MAX_RENTAL_HOURS}.`);
  }
  const price = operator && priceRental(state.vaults[credit], operator, credit, hours);
  if (!price) throw new FlowError("This operator does not offer that GPU. Choose another one.");
  if (input.access === "ssh") {
    const problem = sshKeyProblem(input.sshKey);
    if (problem) throw new FlowError(problem);
  }
  const payment = payWith === "usdg" ? price.total : price.creditsNeeded;
  if (payment > input.maxPayment) throw new FlowError("The price went up before you paid, so nothing was charged. Check the new total and try again.");

  let next = state;
  if (payWith === "usdg") {
    if (price.total > state.balances.usdg) throw new FlowError("You do not have enough USDG for this rental.");
    next = withBalance(next, -price.total);
  } else {
    if (price.creditsNeeded > state.balances.credits[credit]) throw new FlowError(`You do not have enough ${credit} for this rental.`);
    const redeemed = quoteRedeem(state.vaults[credit], price.creditsNeeded);
    next = redeemAtVault(next, credit, price.creditsNeeded, redeemed);
    next = withBalance(next, roundDown(redeemed.out - price.total), credit, -price.creditsNeeded);
    next = log(next, { type: "redeem", credit, usdg: redeemed.out, credits: price.creditsNeeded, detail: "Redeemed to pay for a GPU", at: now });
  }

  const startsAt = input.start === "now" ? now + DEMO_TIMING.paidMs : null;
  const rental: Rental = {
    id: input.id ?? `R-${next.nextId}`,
    credit,
    operatorId: input.operatorId,
    hours,
    pricePerHour: price.pricePerHour,
    rentalPrice: price.rentalPrice,
    reservationFee: price.reservationFee,
    deposit: price.deposit,
    paidWith: payWith,
    creditsSpent: payWith === "credits" ? price.creditsNeeded : 0,
    access: input.access,
    status: "paid",
    createdAt: now,
    reservedUntil: input.start === "later" ? now + RESERVATION_MINUTES * MINUTE : null,
    startsAt,
    readyAt: startsAt && startsAt + DEMO_TIMING.healthCheckMs,
    endsAt: null,
    healthy: input.healthy,
    failedAt: null,
    settlement: null,
  };
  next = { ...next, rentals: [rental, ...next.rentals], nextId: next.nextId + 1 };
  const length = `${hours} ${hours === 1 ? "hour" : "hours"}`;
  next = log(next, {
    type: "rent",
    credit,
    usdg: price.total,
    credits: null,
    detail: `${CREDITS[credit].gpu} for ${length}${input.start === "later" ? ", reserved" : ""}`,
    at: now,
  });
  return { state: next, rental };
}

/** Splits everything in escrow between the renter and the operator. The two shares always add up to the full amount. */
export function settle(rental: Rental, reason: Settlement["reason"], now: number): Settlement {
  const escrow = rental.rentalPrice + rental.reservationFee + rental.deposit;
  let buyer = 0;
  if (reason === "failed-health-check") {
    buyer = escrow;
  } else if (reason === "failed-while-running" || reason === "ended-early") {
    const stoppedAt = Math.min(now, rental.failedAt ?? now);
    const paidTime = rental.hours * HOUR;
    const unusedTime = Math.min(paidTime, Math.max(0, (rental.endsAt ?? stoppedAt) - stoppedAt));
    buyer = (rental.rentalPrice * unusedTime) / paidTime;
    if (reason === "failed-while-running") buyer += rental.reservationFee + rental.deposit;
  } else if (reason === "reservation-cancelled" || reason === "reservation-expired") {
    buyer = rental.rentalPrice;
  }
  buyer = roundDown(buyer);
  return { buyer, operator: Math.round((escrow - buyer) * 1e6) / 1e6, reason };
}

const REFUND_DETAIL: Record<Settlement["reason"], string> = {
  completed: "Rental finished",
  "ended-early": "Unused time after ending early",
  "failed-health-check": "GPU did not pass its health check",
  "failed-while-running": "GPU stopped working",
  "reservation-cancelled": "Reservation cancelled",
  "reservation-expired": "Reservation ran out",
};

function close(state: AppState, rental: Rental, reason: Settlement["reason"], now: number): AppState {
  const settlement = settle(rental, reason, now);
  const status = reason === "completed" || reason === "ended-early" ? "ended" : "refunded";
  const closed: Rental = { ...rental, status, settlement, endsAt: reason === "ended-early" ? now : rental.endsAt };
  const next = { ...state, rentals: state.rentals.map((item) => (item.id === rental.id ? closed : item)) };
  if (settlement.buyer <= 0) return next;
  return log(withBalance(next, settlement.buyer), {
    type: "refund",
    credit: rental.credit,
    usdg: settlement.buyer,
    credits: null,
    detail: REFUND_DETAIL[reason],
    at: now,
  });
}

function findRental(state: AppState, id: string): Rental {
  const rental = state.rentals.find((item) => item.id === id);
  if (!rental) throw new FlowError("That rental could not be found.");
  return rental;
}

const replaceRental = (state: AppState, rental: Rental): AppState => ({
  ...state,
  rentals: state.rentals.map((item) => (item.id === rental.id ? rental : item)),
});

/** Moves rentals forward using saved times, so a refresh or a closed tab never loses one. */
export function tick(state: AppState, now: number): AppState {
  let next = state;
  for (const original of state.rentals) {
    let rental = original;
    if (rental.status === "paid" && rental.reservedUntil !== null && now >= rental.reservedUntil) {
      next = close(next, rental, "reservation-expired", rental.reservedUntil);
      continue;
    }
    if (rental.status === "paid" && rental.startsAt !== null && now >= rental.startsAt) {
      rental = { ...rental, status: "starting" };
      next = replaceRental(next, rental);
    }
    if (rental.status === "starting" && rental.readyAt !== null && now >= rental.readyAt) {
      if (!rental.healthy) {
        next = close(next, rental, "failed-health-check", rental.readyAt);
        continue;
      }
      rental = { ...rental, status: "running", endsAt: rental.readyAt + rental.hours * HOUR };
      next = replaceRental(next, rental);
    }
    if (rental.status === "running" && rental.failedAt !== null && now >= rental.failedAt + AUTO_REFUND_MS) {
      next = close(next, rental, "failed-while-running", rental.failedAt + AUTO_REFUND_MS);
      continue;
    }
    if (rental.status === "running" && rental.endsAt !== null && now >= rental.endsAt) {
      next = close(next, rental, rental.failedAt === null ? "completed" : "failed-while-running", rental.endsAt);
    }
  }
  return next;
}

export function startReservation(state: AppState, id: string, now: number): AppState {
  const rental = findRental(state, id);
  if (rental.status !== "paid" || rental.reservedUntil === null || now >= rental.reservedUntil) {
    throw new FlowError("This reservation can no longer be started.");
  }
  const startsAt = now + DEMO_TIMING.paidMs;
  return replaceRental(state, { ...rental, reservedUntil: null, startsAt, readyAt: startsAt + DEMO_TIMING.healthCheckMs });
}

export function cancelReservation(state: AppState, id: string, now: number): AppState {
  const rental = findRental(state, id);
  if (rental.status !== "paid" || rental.reservedUntil === null) throw new FlowError("This reservation can no longer be cancelled.");
  return close(state, rental, "reservation-cancelled", now);
}

export function endEarly(state: AppState, id: string, now: number): AppState {
  const rental = findRental(state, id);
  if (rental.status !== "running") throw new FlowError("This rental is not running.");
  return close(state, rental, rental.failedAt === null ? "ended-early" : "failed-while-running", now);
}

/** Runs a health check. A working GPU keeps running; a failed one is refunded from escrow. */
export function requestFailureRefund(state: AppState, id: string, now: number): AppState {
  const rental = findRental(state, id);
  if (rental.status !== "running") throw new FlowError("This rental is not running.");
  if (rental.failedAt === null) {
    throw new FlowError("The GPU passed its health check, so there is no fault to refund. You can still end early and get unused time back.");
  }
  return close(state, rental, "failed-while-running", now);
}

/** Prototype only: breaks a running GPU so that the refund flow can be tried. */
export function simulateFault(state: AppState, id: string, now: number): AppState {
  const rental = findRental(state, id);
  if (rental.status !== "running" || rental.failedAt !== null) throw new FlowError("Only a working, running GPU can be broken.");
  return replaceRental(state, { ...rental, healthy: false, failedAt: now });
}

/**
 * Adds a credit's collected fees to its pool. Half becomes reserve for new credits at the current backing, and the
 * other half is paired with those credits. An existing pool only takes amounts that keep its price unchanged;
 * whatever does not fit goes back to the collected fees.
 */
export function addToPool(state: AppState, credit: CreditSymbol, now: number): { state: AppState; added: number } {
  const vault = state.vaults[credit];
  if (vault.feesAccrued < SEED_THRESHOLD) throw new FlowError("Not enough fees have been collected yet.");
  if (vault.supply <= 0) throw new FlowError("There are no credits in supply, so this pool cannot be funded yet.");

  const price = backing(vault);
  const half = vault.feesAccrued / 2;
  const { pool } = vault;
  const empty = !pool || pool.usdg <= 0 || pool.credits <= 0;
  const growth = empty ? 0 : Math.min(half / pool.usdg, half / price / pool.credits);
  const usdgAdded = roundDown(empty ? half : pool.usdg * growth);
  const creditsAdded = roundDown(empty ? half / price : pool.credits * growth);
  const reserveAdded = roundUp(creditsAdded * price);
  const depth = POOL_CONCENTRATION - 1;

  const nextPool = empty
    ? { usdg: usdgAdded, credits: creditsAdded, virtualUsdg: usdgAdded * depth, virtualCredits: creditsAdded * depth }
    : {
        usdg: pool.usdg + usdgAdded,
        credits: pool.credits + creditsAdded,
        virtualUsdg: pool.virtualUsdg * (1 + growth),
        virtualCredits: pool.virtualCredits * (1 + growth),
      };
  const added = roundDown(usdgAdded + reserveAdded);
  const next = withVault(state, credit, {
    ...vault,
    reserve: vault.reserve + reserveAdded,
    supply: vault.supply + creditsAdded,
    feesAccrued: Math.max(0, roundDown(vault.feesAccrued - added)),
    pool: nextPool,
  });
  return { state: log(next, { type: "seed", credit, usdg: added, credits: null, detail: "Fees added to the pool", at: now }), added };
}

export function portfolioValue(state: AppState): number {
  return Object.entries(state.balances.credits).reduce(
    (total, [symbol, amount]) => total + amount * backing(state.vaults[symbol as CreditSymbol]),
    state.balances.usdg,
  );
}

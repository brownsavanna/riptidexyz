import { describe, expect, it } from "vitest";
import { AUTO_REFUND_MS, DEMO_TIMING, OPERATORS, RESERVATION_MINUTES, SAMPLE_SSH_KEY, createSampleState } from "@/data/mockData";
import { addToPool, cancelReservation, endEarly, hoursForCredits, launch, priceRental, quoteTrade, requestFailureRefund, simulateFault, sshKeyProblem, startReservation, tick, trade, type LaunchInput } from "@/lib/engine";
import { backing, poolPrice } from "@/lib/math";
import { CREDIT_SYMBOLS, type AppState, type Rental } from "@/lib/types";

const NOW = 1_800_000_000_000;
const HOUR = 3_600_000;
const order: LaunchInput = { credit: "SURGE", operatorId: "sample-operator-a", hours: 2, access: "jupyter", sshKey: "", payWith: "usdg", start: "now", healthy: true, maxPayment: Infinity };
const ready = NOW + DEMO_TIMING.paidMs + DEMO_TIMING.healthCheckMs;
const fresh = () => createSampleState(NOW);
const get = (state: AppState, id: string) => state.rentals.find((rental) => rental.id === id)!;
const escrow = (rental: Rental) => rental.rentalPrice + rental.reservationFee + rental.deposit;
function expectAllPaidOut(rental: Rental) {
  expect(rental.settlement!.buyer + rental.settlement!.operator).toBeCloseTo(escrow(rental), 6);
}

describe("buying and selling", () => {
  it("buys at the Vault without lowering anyone's backing", () => {
    const before = fresh();
    const after = trade(before, { side: "buy", credit: "SWELL", amount: 100, slippagePct: 0.5, minimum: 0 }, NOW);
    expect(after.route).toBe("vault");
    expect(after.state.balances.usdg).toBe(2_400);
    expect(after.state.balances.credits.SWELL).toBe(after.out);
    expect(backing(after.state.vaults.SWELL)).toBeGreaterThanOrEqual(backing(before.vaults.SWELL) - 1e-9);
    expect(after.state.vaults.SWELL.feesAccrued).toBeCloseTo(268.35, 6);
    expect(after.state.activity[0]).toMatchObject({ type: "mint", usdg: 100, mine: true });
  });
  it("swaps in the pool and leaves the Vault reserve alone", () => {
    const before = fresh();
    const after = trade(before, { side: "sell", credit: "SURGE", amount: 20, slippagePct: 0.5, minimum: 0 }, NOW);
    expect(after.route).toBe("uniswap");
    expect(after.state.vaults.SURGE.reserve).toBe(before.vaults.SURGE.reserve);
    expect(after.state.vaults.SURGE.pool!.credits).toBeCloseTo(before.vaults.SURGE.pool!.credits + 20, 5);
    expect(after.state.activity[0]!.type).toBe("swap");
  });
  it("redeems at the Vault without lowering backing", () => {
    const start = fresh();
    start.balances.credits.SWELL = 50;
    const after = trade(start, { side: "sell", credit: "SWELL", amount: 50, slippagePct: 0.5, minimum: 0 }, NOW);
    expect(after.state.balances.credits.SWELL).toBe(0);
    expect(backing(after.state.vaults.SWELL)).toBeGreaterThanOrEqual(backing(start.vaults.SWELL) - 1e-9);
    expect(after.state.activity[0]!.type).toBe("redeem");
  });
  it("stops when the minimum cannot be met or the balance is too low", () => {
    const quote = quoteTrade(fresh().vaults.SURGE, "buy", 100, 0.5);
    const input = { side: "buy" as const, credit: "SURGE" as const, amount: 100, slippagePct: 0.5 };
    expect(() => trade(fresh(), { ...input, minimum: quote.out + 1 }, NOW)).toThrow(/slippage/);
    expect(() => trade(fresh(), { ...input, amount: 9_999, minimum: 0 }, NOW)).toThrow(/enough USDG/);
    expect(() => trade(fresh(), { ...input, amount: 0, minimum: 0 }, NOW)).toThrow(/above zero/);
    expect(() => trade(fresh(), { ...input, side: "sell", amount: 121, minimum: 0 }, NOW)).toThrow(/enough SURGE/);
  });
});

describe("renting", () => {
  it("takes a 20% operator deposit and moves through every status", () => {
    const { state, rental } = launch(fresh(), order, NOW);
    expect(rental).toMatchObject({ status: "paid", rentalPrice: 5.2, reservationFee: 0.104, deposit: 1.04 });
    expect(state.balances.usdg).toBeCloseTo(2_500 - 5.304, 6);
    const starting = tick(state, NOW + DEMO_TIMING.paidMs);
    expect(get(starting, rental.id).status).toBe("starting");
    const running = tick(starting, ready);
    expect(get(running, rental.id)).toMatchObject({ status: "running", endsAt: ready + 2 * HOUR });
    const ended = get(tick(running, ready + 2 * HOUR), rental.id);
    expect(ended.status).toBe("ended");
    expect(ended.settlement!.buyer).toBe(0);
    expectAllPaidOut(ended);
  });
  it("catches up after the page was closed", () => {
    const { state, rental } = launch(fresh(), order, NOW);
    expect(get(tick(state, ready + 5 * HOUR), rental.id).status).toBe("ended");
  });
  it("pays with credits and records the redemption", () => {
    const { state, rental } = launch(fresh(), { ...order, payWith: "credits" }, NOW);
    expect(state.balances.credits.SURGE).toBeCloseTo(120 - rental.creditsSpent, 6);
    expect(state.balances.usdg).toBeGreaterThanOrEqual(2_500);
    expect(state.balances.usdg).toBeLessThan(2_500.001);
    expect(state.activity.slice(0, 2).map((item) => item.type)).toEqual(["rent", "redeem"]);
  });
  it("finds the most hours a credit balance can redeem for", () => {
    const vault = fresh().vaults.SURGE;
    const operator = OPERATORS[0]!;
    const hours = hoursForCredits(vault, operator, "SURGE", 120);
    expect(priceRental(vault, operator, "SURGE", hours)!.creditsNeeded).toBeLessThanOrEqual(120);
    expect(priceRental(vault, operator, "SURGE", hours + 1)!.creditsNeeded).toBeGreaterThan(120);
    expect(hoursForCredits(vault, operator, "SURGE", 0)).toBe(0);
    expect(hoursForCredits(vault, operator, "SURGE", 1e9)).toBe(168);
  });
  it("refuses bad orders without charging", () => {
    expect(() => launch(fresh(), { ...order, hours: 0 }, NOW)).toThrow(/whole number/);
    expect(() => launch(fresh(), { ...order, credit: "SWELL", operatorId: "sample-operator-b" }, NOW)).toThrow(/does not offer/);
    expect(() => launch(fresh(), { ...order, access: "ssh" }, NOW)).toThrow(/public key/);
    expect(() => launch(fresh(), { ...order, maxPayment: 5 }, NOW)).toThrow(/price went up/);
    expect(() => launch(fresh(), { ...order, credit: "SWELL", payWith: "credits" }, NOW)).toThrow(/enough SWELL/);
  });
  it("accepts public keys and rejects private ones", () => {
    expect(sshKeyProblem(SAMPLE_SSH_KEY)).toBeNull();
    expect(sshKeyProblem("-----BEGIN OPENSSH PRIVATE KEY-----")).toMatch(/private key/);
    expect(sshKeyProblem("hello")).toMatch(/does not look like/);
  });
});

describe("refunds", () => {
  const run = () => {
    const { state, rental } = launch(fresh(), order, NOW);
    return { state: tick(state, ready), id: rental.id };
  };
  it("returns everything plus the deposit when the health check fails", () => {
    const { state, rental } = launch(fresh(), { ...order, healthy: false }, NOW);
    const after = tick(state, ready);
    const closed = get(after, rental.id);
    expect(closed).toMatchObject({ status: "refunded", settlement: { buyer: 6.344, operator: 0 } });
    expect(after.balances.usdg).toBeCloseTo(2_500 + 1.04, 6);
  });
  it("returns the fee, unused time and deposit when a GPU fails halfway", () => {
    const { state, id } = run();
    const broken = simulateFault(state, id, ready + HOUR);
    const later = requestFailureRefund(broken, id, ready + 1.5 * HOUR);
    expect(get(later, id).settlement!.buyer).toBeCloseTo(0.104 + 2.6 + 1.04, 6);
    expect(get(later, id).status).toBe("refunded");
    expectAllPaidOut(get(later, id));
    expect(() => requestFailureRefund(later, id, ready + 2 * HOUR)).toThrow(/not running/);
  });
  it.each([AUTO_REFUND_MS, 9 * HOUR])("refunds a broken GPU automatically, once, when next checked after %i ms", (delay) => {
    const { state, id } = run();
    const broken = simulateFault(state, id, ready + HOUR);
    expect(get(tick(broken, ready + HOUR + AUTO_REFUND_MS - 1), id).status).toBe("running");
    const after = tick(broken, ready + HOUR + delay);
    expect(get(after, id)).toMatchObject({ status: "refunded" });
    expect(get(after, id).settlement!.buyer).toBeCloseTo(3.744, 6);
    const refunds = (current: AppState) => current.activity.filter((item) => item.mine && item.type === "refund" && item.credit === "SURGE").length;
    expect(refunds(after)).toBe(1);
    expect(refunds(tick(after, ready + 20 * HOUR))).toBe(1);
  });
  it("does not refund a healthy GPU as a failure", () => {
    const { state, id } = run();
    expect(() => requestFailureRefund(state, id, ready + HOUR)).toThrow(/passed its health check/);
  });
  it("returns only unused time when a healthy rental ends early", () => {
    const { state, id } = run();
    const rental = get(endEarly(state, id, ready + HOUR / 2), id);
    expect(rental.status).toBe("ended");
    expect(rental.settlement!.buyer).toBeCloseTo(3.9, 6);
    expectAllPaidOut(rental);
  });
});

describe("reservations", () => {
  const reserve = () => launch(fresh(), { ...order, start: "later" }, NOW);
  it("starts when asked", () => {
    const { state, rental } = reserve();
    expect(get(tick(state, NOW + 60_000), rental.id).status).toBe("paid");
    const started = startReservation(state, rental.id, NOW + 60_000);
    expect(get(tick(started, NOW + 120_000), rental.id).status).toBe("running");
  });
  it.each(["cancelled", "expired"])("lets the operator keep the fee and deposit when %s", (how) => {
    const { state, rental } = reserve();
    const after = how === "cancelled" ? cancelReservation(state, rental.id, NOW + 1) : tick(state, NOW + RESERVATION_MINUTES * 60_000);
    const closed = get(after, rental.id);
    expect(closed).toMatchObject({ status: "refunded", settlement: { buyer: 5.2, operator: 1.144, reason: `reservation-${how}` } });
    expectAllPaidOut(closed);
  });
});

describe("adding liquidity", () => {
  it.each(["SURGE", "SWELL"] as const)("moves %s fees into the pool and keeps every price steady", (credit) => {
    const before = fresh();
    const { state, added } = addToPool(before, credit, NOW);
    const [old, vault] = [before.vaults[credit], state.vaults[credit]];
    expect(added).toBeGreaterThan(250);
    expect(vault.feesAccrued + added).toBeCloseTo(old.feesAccrued, 5);
    expect(vault.pool!.usdg).toBeGreaterThan(old.pool?.usdg ?? 0);
    expect(backing(vault)).toBeCloseTo(backing(old), 6);
    expect(poolPrice(vault.pool!)).toBeCloseTo(old.pool ? poolPrice(old.pool) : backing(old), 5);
    expect(state.activity[0]!.type).toBe("seed");
    expect(() => addToPool(state, credit, NOW)).toThrow(/Not enough fees/);
  });
  it("opens trading for a credit that had no pool", () => {
    const { state } = addToPool(fresh(), "SWELL", NOW);
    expect(quoteTrade(state.vaults.SWELL, "buy", 10, 0.5).uniswap).not.toBeNull();
  });
  it("refuses below the threshold", () => expect(() => addToPool(fresh(), "DRIFT", NOW)).toThrow(/Not enough fees/));
});

it("keeps reserves backed through many random trades", () => {
  let state = fresh();
  let seed = 7;
  const random = () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
  for (let i = 0; i < 500; i++) {
    const credit = CREDIT_SYMBOLS[Math.floor(random() * 5)]!;
    const side = random() < 0.5 ? ("buy" as const) : ("sell" as const);
    const amount = Math.floor((side === "buy" ? state.balances.usdg : state.balances.credits[credit]) * random() * 100) / 100;
    if (amount < 0.01) continue;
    const before = backing(state.vaults[credit]);
    state = trade(state, { side, credit, amount, slippagePct: 1, minimum: 0 }, NOW).state;
    expect(backing(state.vaults[credit])).toBeGreaterThan(before - 1e-9);
  }
});

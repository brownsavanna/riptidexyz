import { describe, expect, it } from "vitest";
import { CREDITS, OPERATORS, averageRentalPrice, createSampleState, rentalPriceHistory } from "@/data/mockData";
import { quoteTrade } from "@/lib/engine";
import { parseAmount } from "@/lib/format";
import { backing, creditsNeededFor, gpuMinutesPerCredit, minimumReceived, poolPrice, quoteMint, quotePoolBuy, quotePoolSell, quoteRedeem, roundDown, roundUp } from "@/lib/math";
import { CREDIT_SYMBOLS, type Vault } from "@/lib/types";

const vault: Vault = { reserve: 2_000, supply: 1_000, startingPrice: 2, feesAccrued: 0, feesCollected: 0, pool: null };

describe("vault pricing", () => {
  it("divides the reserve by the credits in supply", () => expect(backing(vault)).toBe(2));
  it("uses the starting price when no credits exist", () => expect(backing({ reserve: 0, supply: 0, startingPrice: 3 })).toBe(3));
  it("mints with a 0.25% fee", () => expect(quoteMint(vault, 100)).toEqual({ out: 49.875, fee: 0.25 }));
  it("redeems with a 0.25% fee", () => expect(quoteRedeem(vault, 50)).toEqual({ out: 99.75, fee: 0.25 }));
  it("finds enough credits to cover a payment, without overshooting", () => {
    for (const amount of [0.01, 1, 4.692, 19.99, 1234.567891]) {
      const needed = creditsNeededFor(vault, amount);
      expect(quoteRedeem(vault, needed).out).toBeGreaterThanOrEqual(amount);
      expect(quoteRedeem(vault, needed - 0.00001).out).toBeLessThan(amount);
    }
  });
  it("rounds to six decimals without floating point slips", () => {
    expect(roundDown(0.29)).toBe(0.29);
    expect(roundUp(0.29)).toBe(0.29);
    expect(roundDown(1.2345678)).toBe(1.234567);
    expect(roundUp(1.2345671)).toBe(1.234568);
  });
});

describe("pool pricing", () => {
  const pool = createSampleState(0).vaults.SURGE.pool!;
  it("charges 0.05% and moves the price against larger trades", () => {
    const small = quotePoolBuy(pool, 10)!;
    const large = quotePoolBuy(pool, 10_000)!;
    expect(small.fee).toBe(0.005);
    expect(large.out / 10_000).toBeLessThan(small.out / 10);
  });
  it("never pays out more than the pool holds", () => {
    expect(quotePoolBuy(pool, 1e9)).toBeNull();
    expect(quotePoolSell(pool, 1e9)).toBeNull();
    expect(quotePoolBuy(null, 10)).toBeNull();
  });
  it("loses money on a round trip", () => {
    const bought = quotePoolBuy(pool, 100)!.out;
    expect(quotePoolSell(pool, bought)!.out).toBeLessThan(100);
  });
  it("picks the pool for small trades and the Vault for large ones", () => {
    const { SURGE, SWELL } = createSampleState(0).vaults;
    expect(quoteTrade(SURGE, "buy", 50, 0.5).best).toBe("uniswap");
    expect(quoteTrade(SURGE, "buy", 10_000, 0.5).best).toBe("vault");
    expect(quoteTrade(SWELL, "buy", 50, 0.5)).toMatchObject({ best: "vault", uniswap: null });
  });
});

describe("trade helpers", () => {
  it("applies slippage as a percentage", () => expect(minimumReceived(100, 0.5)).toBe(99.5));
  it("works out GPU minutes from the backing and the rental price", () => expect(gpuMinutesPerCredit(2, 4)).toBe(30));
  it("reads only plain positive amounts", () => {
    expect(parseAmount("12.5")).toBe(12.5);
    expect(parseAmount(".5")).toBe(0.5);
    for (const bad of ["", "-1", "1e5", "abc", "1.1234567", "."]) expect(parseAmount(bad)).toBeNull();
  });
});

describe("sample data", () => {
  it.each(CREDIT_SYMBOLS)("%s has a full price history, operators and a sensible pool", (symbol) => {
    const history = rentalPriceHistory(symbol);
    expect(history).toHaveLength(31);
    expect(history.at(-1)).toBeCloseTo(averageRentalPrice(symbol), 10);
    const { pool, ...rest } = createSampleState(0).vaults[symbol];
    if (pool) expect(Math.abs(poolPrice(pool) / backing(rest) - 1)).toBeLessThan(0.0025);
    expect(OPERATORS.filter((operator) => operator.pricePerHour[symbol]).length).toBeGreaterThanOrEqual(2);
    expect(CREDITS[symbol].symbol).toBe(symbol);
  });
});

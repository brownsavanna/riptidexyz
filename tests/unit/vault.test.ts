import { describe, expect, it } from "vitest";
import { UserRejectedRequestError } from "viem";
import { explain, isTooSmallOnChain, minimumOnChain, onChainBacking, quoteOnChain, wasDeclined } from "@/lib/vault";

const empty = { reserve: 0n, supply: 0n, startPrice: 2_460_000n };

describe("testnet Vault pricing", () => {
  it("matches the contract's tested numbers", () => {
    expect(quoteOnChain(empty, "buy", 100_000_000n)).toEqual({ out: 40_548_780n, fee: 250_000n });
    expect(onChainBacking(empty)).toBe(2.46);
  });
  it("never lets a round trip profit", () => {
    for (const amount of [1n, 999n, 1_234_567n, 500_000_000n]) {
      const { out, fee } = quoteOnChain(empty, "buy", amount);
      const after = { ...empty, reserve: amount - fee, supply: out };
      expect(quoteOnChain(after, "sell", out).out).toBeLessThanOrEqual(amount);
    }
  });
  it("catches trades that are too small to give anything back", () => {
    expect(quoteOnChain(empty, "buy", 1n).out).toBe(0n);
    // This one would give back a single unit, but no slippage limit can protect it.
    expect(quoteOnChain(empty, "sell", 1n).out).toBe(1n);
    for (const side of ["buy", "sell"] as const) {
      expect(isTooSmallOnChain(quoteOnChain(empty, side, 1n).out, 0.5)).toBe(true);
      expect(isTooSmallOnChain(quoteOnChain(empty, side, 1_000_000n).out, 1)).toBe(false);
    }
  });
  it("rounds the slippage minimum down", () => {
    expect(minimumOnChain(1_000_001n, 0.5)).toBe(995_000n);
    expect(minimumOnChain(1_000_000n, 0.1)).toBe(999_000n);
  });
});

describe("wallet errors", () => {
  it("recognises a declined request inside another error", () => {
    const error = new Error("outer", { cause: new UserRejectedRequestError(new Error("no")) });
    expect(wasDeclined(error)).toBe(true);
    expect(explain(error).message).toContain("You declined");
  });
  it("explains a price that moved", () => {
    expect(explain(new Error("x", { cause: { data: { errorName: "BelowMinimum" } } })).message).toContain("slippage limit");
  });
});

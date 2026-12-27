import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_TIMING, createSampleState } from "@/data/mockData";
import { addToPool, startReservation, launch } from "@/lib/engine";
import type { AppState } from "@/lib/types";

const KEY = "riptyde:state";
const STEP = DEMO_TIMING.actionMs;
let saved: Map<string, string>;
const state = (): AppState => JSON.parse(saved.get(KEY)!);
const spend = (amount: number) => (current: AppState) => ({ state: { ...current, balances: { ...current.balances, usdg: current.balances.usdg - amount } }, result: current.balances.usdg });

beforeEach(() => {
  vi.useFakeTimers({ now: 1_800_000_000_000 });
  vi.resetModules();
  saved = new Map();
  vi.stubGlobal("window", { localStorage: { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => saved.set(key, value), removeItem: (key: string) => saved.delete(key) } });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("actions pressed at the same time", () => {
  it("run one after another, each from the state the last one saved", async () => {
    const { perform } = await import("@/lib/store");
    const seen = Promise.all([perform(spend(100)), perform(spend(50)), perform(spend(25))]);
    await vi.advanceTimersByTimeAsync(STEP);
    expect(state().balances.usdg).toBe(2_400);
    await vi.advanceTimersByTimeAsync(STEP);
    expect(state().balances.usdg).toBe(2_350);
    await vi.advanceTimersByTimeAsync(STEP);
    expect(await seen).toEqual([2_500, 2_400, 2_350]);
    expect(state().balances.usdg).toBe(2_325);
  });

  it("keeps both changes for two pools and a rental card", async () => {
    const { perform } = await import("@/lib/store");
    const held = launch(createSampleState(Date.now()), { credit: "EDDY", operatorId: "sample-operator-b", hours: 2, access: "jupyter", sshKey: "", payWith: "usdg", start: "later", healthy: true, maxPayment: 100 }, Date.now());
    saved.set(KEY, JSON.stringify(held.state));
    const add = (credit: "SURGE" | "SWELL") => perform((current, now) => ({ state: addToPool(current, credit, now).state, result: null }));
    const all = Promise.all([add("SURGE"), add("SWELL"), perform((current, now) => ({ state: startReservation(current, held.rental.id, now), result: null }))]);
    await vi.advanceTimersByTimeAsync(3 * STEP);
    await all;
    expect(state().vaults.SURGE.feesAccrued).toBeLessThan(250);
    expect(state().vaults.SWELL.pool).not.toBeNull();
    expect(state().rentals.find(({ id }) => id === held.rental.id)!.reservedUntil).toBeNull();
  });

  it("carries on after one fails", async () => {
    const { perform } = await import("@/lib/store");
    const bad = expect(perform(() => { throw new Error("no"); })).rejects.toThrow("no");
    const good = perform(spend(10));
    await vi.advanceTimersByTimeAsync(2 * STEP);
    await bad;
    expect(await good).toBe(2_500);
    expect(state().balances.usdg).toBe(2_490);
  });

  it("cancels everything still waiting when the sample data is reset", async () => {
    const { perform, resetSampleData } = await import("@/lib/store");
    const waiting = [perform(spend(100)), perform(spend(100))].map((action) => expect(action).rejects.toThrow(/was reset/));
    resetSampleData();
    const later = perform(spend(1));
    await vi.advanceTimersByTimeAsync(3 * STEP);
    await Promise.all(waiting);
    await later;
    expect(state().balances.usdg).toBe(2_499);
  });
});

it("keeps data saved before the running totals existed", async () => {
  const { totals, ...older } = createSampleState(Date.now());
  saved.set(KEY, JSON.stringify({ ...older, balances: { ...older.balances, usdg: 77 } }));
  const { perform } = await import("@/lib/store");
  const done = perform((current) => ({ state: current, result: current }));
  await vi.advanceTimersByTimeAsync(STEP);
  expect(await done).toMatchObject({ balances: { usdg: 77 }, totals });
});

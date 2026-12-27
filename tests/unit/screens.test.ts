import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SITE } from "@/config/site";
import { PLACEHOLDER_CONTRACTS, createSampleState } from "@/data/mockData";
import { ACTIVITY_LIMIT, cancelReservation, endEarly, launch, requestFailureRefund, simulateFault, tick, trade, type LaunchInput } from "@/lib/engine";
import type { AppState } from "@/lib/types";

const NOW = 1_800_000_000_000;
const HOUR = 3_600_000;
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

// Loading the wallet library for the first time can take a while.
vi.setConfig({ testTimeout: 60_000 });
afterEach(() => vi.unstubAllEnvs());

describe("rental messages", () => {
  const order: LaunchInput = { credit: "SURGE", operatorId: "sample-operator-a", hours: 2, access: "jupyter", sshKey: "", payWith: "usdg", start: "now", healthy: true, maxPayment: 100 };
  const message = async (input: Partial<LaunchInput>, change: (state: AppState, id: string) => AppState) => {
    const { RentalSteps } = await import("@/components/rental");
    const { state, rental } = launch(createSampleState(NOW), { ...order, ...input }, NOW);
    return text(renderToStaticMarkup(createElement(RentalSteps, { rental: change(state, rental.id).rentals.find(({ id }) => id === rental.id)! })));
  };
  const running = (state: AppState) => tick(state, NOW + 10_000);

  it("mentions the operator's deposit only when the GPU failed", async () => {
    expect(await message({ healthy: false }, running)).toMatch(/did not pass its health check\. We returned 6\.34 USDG, which includes the operator's deposit/);
    expect(await message({}, (state, id) => requestFailureRefund(simulateFault(running(state), id, NOW + HOUR), id, NOW + HOUR))).toMatch(/while it was running.*operator's deposit/);
  });
  it("explains a hold that ran out or was cancelled", async () => {
    const expired = await message({ start: "later" }, (state) => tick(state, NOW + HOUR));
    const cancelled = await message({ start: "later" }, (state, id) => cancelReservation(state, id, NOW + 1));
    expect(expired).toMatch(/hold ran out.*rental price of 5\.20 USDG/);
    expect(cancelled).toMatch(/You cancelled.*rental price of 5\.20 USDG/);
    for (const shown of [expired, cancelled]) expect(shown).not.toMatch(/health check|deposit/);
  });
  it("says when a rental has ended", async () => {
    const finished = await message({}, (state) => tick(state, NOW + 5 * HOUR));
    const early = await message({}, (state, id) => endEarly(running(state), id, NOW + HOUR));
    expect(finished).toMatch(/has finished/);
    expect(early).toMatch(/ended this rental early\. We returned/);
    for (const shown of [finished, early]) expect(shown).not.toMatch(/Checking the GPU|deposit/);
  });
});

it("keeps counting on the scoreboard after old entries leave the list", async () => {
  const { SampleScoreboard } = await import("@/components/Scoreboard");
  let state = createSampleState(NOW);
  for (let i = 0; i < ACTIVITY_LIMIT + 50; i++) state = trade(state, { side: "buy", credit: "SWELL", amount: 1, slippagePct: 1, minimum: 0 }, NOW).state;
  expect(state.activity).toHaveLength(ACTIVITY_LIMIT);
  expect(state.totals.mint).toEqual({ count: 252, usdg: 900 });
  expect(state.totals.swap).toEqual({ count: 2, usdg: 144.2 });
  const board = text(renderToStaticMarkup(createElement(SampleScoreboard, { state })));
  expect(board).toContain("Credit mints 252 900.00 USDG paid in");
  expect(board).toContain("Swaps 2 144.20 USDG traded");
});

describe("docs", () => {
  const docs = async (vault: string) => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_VAULT_ADDRESS", vault);
    const { default: DocsPage } = await import("@/app/docs/page");
    return text(renderToStaticMarkup(createElement(DocsPage)));
  };
  it.each([["", "It is not live here"], ["0x5FbDB2315678afecb367f032d93F642f64180aa3", "It is live on the testnet"]])("describes the contracts truthfully with the Vault address set to %j", async (vault, status) => {
    const page = await docs(vault);
    expect(page).toContain("contracts/src/RiptydeVault.sol");
    expect(page).toContain(status);
    expect(page).toContain("has not been audited");
    expect(page).toContain("rental escrow and settlement contracts have not been written yet");
    expect(page).not.toMatch(/No contracts have been written|None have been written/);
  });
});

describe("placeholders and the deploy page", () => {
  it("uses only addresses that cannot be real", async () => {
    expect(SITE.domain).toMatch(/\.example$/);
    for (const { address } of PLACEHOLDER_CONTRACTS) expect(address).toMatch(/^0x0{40}$/);
  });
  it.each([undefined, "", "0", "true", "yes", " 1", "11"])("answers 404 when SHOW_DEPLOY_PAGE is %j", async (value) => {
    vi.stubEnv("SHOW_DEPLOY_PAGE", value);
    const { default: Page } = await import("@/app/deploy/page");
    expect(() => Page()).toThrow(expect.objectContaining({ digest: expect.stringContaining("404") }));
  });
  it("warns the owner when it is switched on", async () => {
    vi.stubEnv("SHOW_DEPLOY_PAGE", "1");
    const { default: Page } = await import("@/app/deploy/page");
    const { AuthProvider } = await import("@/components/auth");
    expect(text(renderToStaticMarkup(createElement(AuthProvider, null, createElement(Page))))).toContain("Keep it switched off in production");
  });
});

"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { CREDITS, averageRentalPrice } from "@/data/mockData";
import { quoteTrade, trade, type Side } from "@/lib/engine";
import { credits, parseAmount, percent, usd, usdg } from "@/lib/format";
import { backing, gpuMinutesPerCredit, roundDown } from "@/lib/math";
import { perform, useAction, useAppState } from "@/lib/store";
import type { CreditSymbol } from "@/lib/types";
import { VAULT_ADDRESS } from "@/lib/vault";
import { useAuth } from "../auth";
import { SampleScoreboard } from "../Scoreboard";
import { TierGrid } from "../TierGrid";
import { ActionNotice, BusyLabel, Choices, CreditChoices, Notice, PageLoading, PageTitle, Row, SampleTag } from "../ui";
import { WalletTrade } from "./WalletTrade";

const SIDES = [
  { value: "buy", label: "Buy" },
  { value: "sell", label: "Sell" },
] as const;
const SHARES = [
  { label: "25%", share: 0.25 },
  { label: "50%", share: 0.5 },
  { label: "Max", share: 1 },
];
const SLIPPAGE_OPTIONS = ["0.1", "0.5", "1"];
const MAX_SLIPPAGE = 10;

function RouteQuote({ name, best, fee, out, children }: { name: string; best: boolean; fee: string; out: string | null; children: ReactNode }) {
  return (
    <div className={`rounded-2xl border p-4 ${best ? "border-accent bg-raised" : "border-line"}`}>
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">{name}</h3>
        {best && <span className="pill">Best route</span>}
      </div>
      <p className="mt-2 text-xl font-bold break-words">{out ?? "Not available"}</p>
      <p className="mt-1 text-sm text-muted">{out ? `Fee ${fee}` : children}</p>
    </div>
  );
}

/** A connected wallet trades on the testnet once a Vault is deployed. Everyone else trades sample balances. */
export function TradeView(props: { initialCredit: CreditSymbol }) {
  const { session } = useAuth();
  return session?.method === "wallet" && VAULT_ADDRESS ? <WalletTrade {...props} /> : <SampleTrade {...props} />;
}

function SampleTrade({ initialCredit }: { initialCredit: CreditSymbol }) {
  const state = useAppState();
  const { session, openSignIn } = useAuth();
  const { status, busy, run, clear } = useAction();
  const [side, setSide] = useState<Side>("buy");
  const [credit, setCredit] = useState<CreditSymbol>(initialCredit);
  const [amountText, setAmountText] = useState("100");
  const [slippageText, setSlippageText] = useState("0.5");

  const title = <PageTitle title="Trade credits">Buy credits with USDG, or sell them back. We compare two routes and use the one that gives you more.</PageTitle>;
  if (!state) return <>{title}<PageLoading /></>;

  const vault = state.vaults[credit];
  const inUnit = side === "buy" ? "USDG" : credit;
  const balance = side === "buy" ? state.balances.usdg : state.balances.credits[credit];
  const amount = parseAmount(amountText);
  const slippage = parseAmount(slippageText);
  const slippageProblem = slippage === null || slippage > MAX_SLIPPAGE ? `Enter a slippage limit from 0% to ${MAX_SLIPPAGE}%.` : null;
  const amountProblem = amountText.trim() === "" ? null : amount === null ? "Enter a plain number with up to six decimals." : amount === 0 ? "Enter an amount above zero." : session && amount > balance ? `You have ${side === "buy" ? usdg(balance) : `${credits(balance)} ${credit}`}. Enter a smaller amount.` : null;
  const quote = amount && slippage !== null && !slippageProblem ? quoteTrade(vault, side, amount, slippage) : null;
  const viaVault = !quote || quote.best === "vault";
  /** Only the Vault creates or destroys credits, so a Uniswap trade is never called minting or redeeming. */
  const verb = side === "buy" ? (viaVault ? "Mint" : "Buy") : viaVault ? "Redeem" : "Sell";
  const showOut = (value: number) => (side === "buy" ? `${credits(value)} ${credit}` : usdg(value));

  const change = (apply: () => void) => {
    clear();
    apply();
  };
  const submit = () => {
    if (!session) return openSignIn();
    if (!quote || !amount || slippage === null) return;
    void run(async () => {
      const result = await perform((current, now) => {
        const done = trade(current, { side, credit, amount, slippagePct: slippage, minimum: quote.minimum }, now);
        return { state: done.state, result: done };
      });
      setAmountText("");
      return `${side === "buy" ? "Bought" : "Sold"}. You received ${showOut(result.out)} through ${result.route === "vault" ? "the Vault" : "Uniswap v3"}.`;
    });
  };

  return (
    <>
      {title}
      <div className="grid items-start gap-8 lg:grid-cols-2">
        <form
          className="panel-lift grid min-w-0 gap-6 p-4 sm:p-7"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <Choices legend="Buy or sell" hideLegend options={SIDES} value={side} onChange={(value) => change(() => (setSide(value), setAmountText("")))} />
          <CreditChoices legend="Credit" value={credit} onChange={(value) => change(() => setCredit(value))} />

          <div>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <label htmlFor="amount" className="font-semibold">{side === "buy" ? "USDG to spend" : `${credit} to sell`}</label>
              {session && <span className="text-sm text-muted">You have {side === "buy" ? usdg(balance) : `${credits(balance)} ${credit}`}</span>}
            </div>
            <div className="relative">
              <input id="amount" className="input !min-h-16 pr-24 !text-3xl font-bold" inputMode="decimal" autoComplete="off" placeholder="0" value={amountText} aria-invalid={Boolean(amountProblem)} aria-describedby="amount-problem" onChange={(event) => change(() => setAmountText(event.target.value))} />
              <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center font-bold text-muted">{inUnit}</span>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {SHARES.map(({ label, share }) => (
                <button key={label} type="button" className="btn btn-quiet" onClick={() => (session ? change(() => setAmountText(String(roundDown(balance * share)))) : openSignIn())}>
                  {label}
                </button>
              ))}
            </div>
            <p id="amount-problem" className="mt-2 font-medium text-bad empty:hidden">{amountProblem}</p>
          </div>

          <div className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 rounded-2xl border border-line bg-raised px-4 py-2">
            <span className="text-muted">You receive about</span>
            <span className="min-w-0 text-2xl font-bold break-all">{quote ? showOut(quote.out) : "0"}</span>
          </div>

          <div>
            <h2 className="mb-2 text-base font-semibold tracking-normal">Compare routes</h2>
            {quote ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <RouteQuote name="Vault" best={quote.best === "vault"} fee={`0.25% (${usdg(quote.vault.fee)})`} out={showOut(quote.vault.out)}>{null}</RouteQuote>
                <RouteQuote name="Uniswap v3" best={quote.best === "uniswap"} fee={`0.05% (${usdg(quote.uniswap?.fee ?? 0)})`} out={quote.uniswap && showOut(quote.uniswap.out)}>
                  {vault.pool ? "This trade is too large for the pool." : `${credit} has no trading pool yet.`}
                </RouteQuote>
              </div>
            ) : (
              <p className="rounded-2xl border border-dashed border-control px-4 py-6 text-center text-muted">Enter an amount to see both prices.</p>
            )}
          </div>

          <fieldset className="min-w-0">
            <legend className="font-semibold">Slippage limit</legend>
            <p className="mt-1 mb-2 text-sm text-muted">Prices can move while a trade goes through. If you would get less than this limit allows, the trade stops.</p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-[repeat(3,5rem)_1fr]">
              {SLIPPAGE_OPTIONS.map((option) => (
                <button key={option} type="button" aria-pressed={slippageText === option} className="btn btn-quiet" onClick={() => change(() => setSlippageText(option))}>
                  {option}%
                </button>
              ))}
              <label className="relative col-span-3 sm:col-span-1">
                <span className="sr-only">Slippage limit in percent</span>
                <input className="input pr-9" inputMode="decimal" autoComplete="off" value={slippageText} aria-invalid={Boolean(slippageProblem)} onChange={(event) => change(() => setSlippageText(event.target.value))} />
                <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center font-semibold text-muted">%</span>
              </label>
            </div>
            {slippageProblem && <p className="mt-2 font-medium text-bad">{slippageProblem}</p>}
          </fieldset>
          {slippage !== null && slippage > 2 && !slippageProblem && <Notice tone="warn">A limit of {percent(slippage, 6)} could give you a much worse price.</Notice>}

          {quote && (
            <dl className="border-t border-line pt-3">
              <Row label="Minimum received" strong>{showOut(quote.minimum)}</Row>
            </dl>
          )}
          <p className="text-center text-sm text-muted">{viaVault ? "0.25% vault fee" : "0.05% pool fee"} · Instant settlement</p>
          <button type="submit" className="btn btn-primary min-h-13 w-full text-lg" disabled={Boolean(session) && (busy || !quote || Boolean(amountProblem))}>
            <BusyLabel busy={busy} working={side === "buy" ? "Buying" : "Selling"}>{verb} {credit} Credits</BusyLabel>
          </button>
          {!session && <p className="text-center text-sm text-muted">You will be asked to sign in first.</p>}
          <ActionNotice status={status} />
          {session?.method === "wallet" && <p className="text-sm text-muted">Trading from your own wallet is not switched on yet. This uses sample balances, and nothing in your wallet moves.</p>}
        </form>

        <aside className="grid min-w-0 gap-8">
          <TierGrid
            title="Live GPU credits"
            tag={<SampleTag />}
            selected={credit}
            onSelect={(value) => change(() => setCredit(value))}
            facts={(symbol) => [
              ["GPU per hour", usd(averageRentalPrice(symbol))],
              ["Backing", usd(backing(state.vaults[symbol]), 4)],
            ]}
          />
          <SampleScoreboard state={state} strip />
          <section className="panel p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-bold">{credit}</h2>
              <SampleTag />
            </div>
            <p className="mt-1 text-muted">{CREDITS[credit].gpu}. {CREDITS[credit].goodFor}.</p>
            <dl className="mt-3 divide-y divide-line">
              <Row label="Backing">{usd(backing(vault), 4)}</Row>
              <Row label="GPU time per credit">{gpuMinutesPerCredit(backing(vault), averageRentalPrice(credit)).toFixed(1)} min</Row>
              <Row label="USDG in the pool">{vault.pool ? usd(vault.pool.usdg, 0) : "No pool yet"}</Row>
            </dl>
            <p className="mt-3 text-sm text-muted">Backing does not follow GPU rental prices. The amount of GPU time a credit buys does.</p>
            <Link href={`/gpu?credit=${credit}`} className="btn btn-quiet mt-4 w-full">Redeem {credit} for GPU</Link>
          </section>
          <section className="px-1 text-sm leading-relaxed text-muted">
            <h2 className="mb-1 text-base font-bold tracking-normal text-ink">What are the two routes?</h2>
            <p>The Vault creates and buys back credits at their backing. Uniswap v3 is a public exchange, where the price moves with each trade.</p>
          </section>
        </aside>
      </div>
    </>
  );
}

"use client";

import { useState } from "react";
import { formatUnits, parseUnits } from "viem";
import { CREDITS } from "@/data/mockData";
import type { Side } from "@/lib/engine";
import { credits, parseAmount, usd } from "@/lib/format";
import { useAction, useNow } from "@/lib/store";
import { robinhoodTestnetChain } from "@/lib/testnet";
import type { CreditSymbol } from "@/lib/types";
import { VAULT_ADDRESS, claimTestUsdg, isTooSmallOnChain, minimumOnChain, onChainBacking, quoteOnChain, tradeOnChain } from "@/lib/vault";
import { TestnetScoreboard } from "../Scoreboard";
import { TierGrid } from "../TierGrid";
import { ActionNotice, BusyLabel, Choices, CreditChoices, Notice, PageLoading, PageTitle, Row } from "../ui";
import { useVault, useWalletAddress } from "../useVault";

const SIDES = [
  { value: "buy", label: "Buy" },
  { value: "sell", label: "Sell" },
] as const;
const SLIPPAGE = [
  { value: "0.1", label: "0.1%" },
  { value: "0.5", label: "0.5%" },
  { value: "1", label: "1%" },
] as const;
const toNumber = (value: bigint) => Number(formatUnits(value, 6));
const explorer = robinhoodTestnetChain.blockExplorers.default.url;

/** Trades with the connected wallet on the testnet Vault. Only shown when a Vault address is set. */
export function WalletTrade({ initialCredit }: { initialCredit: CreditSymbol }) {
  const account = useWalletAddress();
  const { data, failed, refresh } = useVault(account);
  const now = useNow();
  const { status, busy, run, clear } = useAction();
  const [side, setSide] = useState<Side>("buy");
  const [credit, setCredit] = useState<CreditSymbol>(initialCredit);
  const [text, setText] = useState("");
  const [slippage, setSlippage] = useState<(typeof SLIPPAGE)[number]["value"]>("0.5");
  const [step, setStep] = useState("");
  const [claiming, setClaiming] = useState(false);
  const [receipt, setReceipt] = useState<string | null>(null);

  const title = <PageTitle title="Trade credits">Buy and sell credits from your own wallet on {robinhoodTestnetChain.name}. This uses test money that has no value.</PageTitle>;
  if (!data || !account || !VAULT_ADDRESS) return <>{title}{failed ? <Notice tone="bad">The testnet is not answering. This page keeps trying by itself.</Notice> : <PageLoading />}</>;

  const vault = VAULT_ADDRESS;
  const market = data.credits[credit];
  const balance = side === "buy" ? data.usdg : market.balance;
  const unit = side === "buy" ? "tUSDG" : credit;
  const outUnit = side === "buy" ? credit : "tUSDG";
  const amount = parseAmount(text) === null ? null : parseUnits(text.trim(), 6);
  const typingProblem = text.trim() === "" ? null : amount === null ? "Enter a plain number with up to six decimals." : amount === 0n ? "Enter an amount above zero." : amount > balance ? `You have ${credits(toNumber(balance))} ${unit}. Enter a smaller amount.` : null;
  const estimate = amount && !typingProblem ? quoteOnChain(market, side, amount) : null;
  const tooSmall = estimate !== null && isTooSmallOnChain(estimate.out, Number(slippage));
  const problem = tooSmall ? "Amount too small after the fee. Enter a larger amount." : typingProblem;
  const quote = tooSmall ? null : estimate;
  const minimum = quote && minimumOnChain(quote.out, Number(slippage));
  const canClaim = Number(data.nextClaimAt) * 1000 <= now;

  const change = (apply: () => void) => {
    if (busy) return;
    clear();
    setReceipt(null);
    apply();
  };
  const submit = () => {
    if (!amount || !minimum || busy) return;
    setClaiming(false);
    setReceipt(null);
    setStep("Check your wallet");
    void run(async () => {
      try {
        setReceipt(await tradeOnChain(vault, { side, credit, amount, minimum }, setStep));
        setText("");
        return `${side === "buy" ? "Bought" : "Sold"}. The network confirmed your trade.`;
      } finally {
        await refresh();
      }
    });
  };
  const claim = () => {
    if (busy) return;
    setClaiming(true);
    setReceipt(null);
    void run(async () => {
      setReceipt(await claimTestUsdg(vault));
      await refresh();
      return "1,000 test USDG is in your wallet.";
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
          <Choices legend="Buy or sell" hideLegend options={SIDES} value={side} onChange={(value) => change(() => (setSide(value), setText("")))} />
          <CreditChoices legend="Credit" value={credit} onChange={(value) => change(() => (setCredit(value), setText("")))} />
          <div>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <label htmlFor="amount" className="font-semibold">{side === "buy" ? "Test USDG to spend" : `${credit} to sell`}</label>
              <span className="text-sm text-muted">You have {credits(toNumber(balance))} {unit}</span>
            </div>
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <input id="amount" className="input !min-h-16 min-w-0 !text-3xl font-bold" inputMode="decimal" autoComplete="off" placeholder="0" value={text} disabled={busy} aria-invalid={Boolean(problem)} aria-describedby="amount-problem" onChange={(event) => change(() => setText(event.target.value))} />
              <button type="button" className="btn btn-quiet px-5" disabled={busy || balance === 0n} onClick={() => change(() => setText(formatUnits(balance, 6)))}>Max</button>
            </div>
            <p id="amount-problem" className="mt-2 font-medium text-bad empty:hidden">{problem}</p>
          </div>
          <div className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 rounded-2xl border border-line bg-raised px-4 py-2">
            <span className="text-muted">You receive about</span>
            <span className="min-w-0 text-2xl font-bold break-all">{quote ? credits(toNumber(quote.out)) : "0"} {outUnit}</span>
          </div>
          <Choices legend="Slippage limit" options={SLIPPAGE} value={slippage} onChange={(value) => change(() => setSlippage(value))} className="grid grid-cols-3 gap-2" />
          {quote && minimum !== null && (
            <dl className="border-t border-line pt-3">
              <Row label="Vault fee (0.25%)">{credits(toNumber(quote.fee))} tUSDG</Row>
              <Row label="Minimum received" strong>{credits(toNumber(minimum))} {outUnit}</Row>
            </dl>
          )}
          <p className="text-center text-sm text-muted">0.25% vault fee · Settles when the network confirms it</p>
          <button type="submit" className="btn btn-primary min-h-13 w-full text-lg" disabled={busy || !minimum}>
            <BusyLabel busy={busy && !claiming} working={step}>{side === "buy" ? "Mint" : "Redeem"} {credit} Credits</BusyLabel>
          </button>
          <ActionNotice status={status} />
          {receipt && <a href={`${explorer}/tx/${receipt}`} target="_blank" rel="noreferrer" className="btn btn-quiet w-full">See it on the testnet explorer</a>}
          {side === "buy" && <p className="text-sm text-muted">Your wallet may ask twice: first to allow this exact amount of test USDG, then to make the trade.</p>}
        </form>

        <aside className="grid min-w-0 gap-8">
          <TierGrid
            title="Live GPU credits"
            tag={<span className="pill">Testnet</span>}
            selected={credit}
            onSelect={(value) => change(() => (setCredit(value), setText("")))}
            facts={(symbol) => [
              ["Backing", usd(onChainBacking(data.credits[symbol]), 4)],
              ["You have", credits(toNumber(data.credits[symbol].balance))],
            ]}
          />
          <TestnetScoreboard strip />
          <section className="panel p-5">
            <h2 className="text-xl font-bold">Your wallet</h2>
            <dl className="mt-3 divide-y divide-line">
              <Row label="Test USDG">{credits(toNumber(data.usdg))}</Row>
              <Row label={`${credit} (${CREDITS[credit].gpu})`}>{credits(toNumber(market.balance))}</Row>
              <Row label="Backing">{usd(onChainBacking(market), 4)}</Row>
            </dl>
            <button type="button" className="btn btn-quiet mt-4 w-full" disabled={busy || !canClaim} onClick={claim}>
              <BusyLabel busy={busy && claiming} working="Check your wallet">{canClaim ? "Get 1,000 test USDG" : "Test USDG claimed today"}</BusyLabel>
            </button>
            {failed && <p className="mt-3 text-sm text-warn">The testnet is slow to answer. These numbers may be out of date.</p>}
          </section>
          <section className="px-1 text-sm leading-relaxed text-muted">
            <h2 className="mb-1 text-base font-bold tracking-normal text-ink">What is real here?</h2>
            <p>These trades are real testnet transactions through the Vault. There is no Uniswap pool on the testnet yet. GPU rentals, liquidity and My GPUs still use separate sample balances.</p>
          </section>
        </aside>
      </div>
    </>
  );
}

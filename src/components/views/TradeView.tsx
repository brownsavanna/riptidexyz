"use client";

import Link from "next/link";
import { useState } from "react";
import { formatUnits, parseUnits } from "viem";
import { VAULT_ADDRESS, explorerTx, robinhoodChain } from "@/config/network";
import { CREDITS, type CreditSymbol } from "@/data/credits";
import { credits, fromUnits, parseAmount, percent, usd } from "@/lib/format";
import { cheapest } from "@/lib/offers";
import { useAction } from "@/lib/store";
import { backingOf, isTooSmall, minimumOut, quote as quoteTrade, trade, type Side } from "@/lib/vault";
import { useAuth } from "../auth";
import { Scoreboard } from "../Scoreboard";
import { TierGrid } from "../TierGrid";
import { ActionNotice, BusyLabel, Choices, CreditChoices, EmptyState, ExternalLink, LiveTag, Notice, PageLoading, PageTitle, Row } from "../ui";
import { useOffers, useVault } from "../useVault";

const SIDES = [
  { value: "buy", label: "Buy" },
  { value: "sell", label: "Redeem" },
] as const;
const SLIPPAGE = [
  { value: "0.1", label: "0.1%" },
  { value: "0.5", label: "0.5%" },
  { value: "1", label: "1%" },
] as const;

export function TradeView({ initialCredit }: { initialCredit: CreditSymbol }) {
  const { address: account, openWallet } = useAuth();
  const { data, failed, refresh } = useVault(account);
  const offers = useOffers().data;
  const { status, busy, run, clear } = useAction();
  const [side, setSide] = useState<Side>("buy");
  const [credit, setCredit] = useState<CreditSymbol>(initialCredit);
  const [text, setText] = useState("");
  const [slippage, setSlippage] = useState<(typeof SLIPPAGE)[number]["value"]>("0.5");
  const [step, setStep] = useState("");
  const [receipt, setReceipt] = useState<string | null>(null);

  const change = (apply: () => void) => {
    if (busy) return;
    clear();
    setReceipt(null);
    apply();
  };
  const pick = (value: CreditSymbol) => change(() => (setCredit(value), setText("")));
  const title = <PageTitle title="Trade credits">Buy credits with USDG, or redeem them for USDG. Every trade goes from your own wallet to the Vault on {robinhoodChain.name}.</PageTitle>;
  const perHour = (symbol: CreditSymbol) => {
    const best = offers && cheapest(offers.offers, symbol);
    return best ? usd(best.pricePerHourUsd) : offers ? "None free" : "–";
  };
  const tiers = (
    <TierGrid
      title="GPU credits"
      tag={(data || offers) && <LiveTag />}
      selected={credit}
      onSelect={pick}
      facts={(symbol) => [
        ["GPU per hour", perHour(symbol)],
        ["Backing", data ? usd(backingOf(data.credits[symbol]), 4) : "–"],
      ]}
    />
  );

  if (!VAULT_ADDRESS) {
    return (
      <>
        {title}
        <div className="grid items-start gap-8 lg:grid-cols-2">
          <div className="panel-lift">
            <EmptyState title="Credit trading is not open yet">
              <p>It opens once the Vault is live on {robinhoodChain.name}. You can already rent a GPU with USDG.</p>
              <Link href="/gpu" className="btn btn-primary mt-5">Rent with USDG</Link>
            </EmptyState>
          </div>
          {tiers}
        </div>
      </>
    );
  }
  if (!data) return <>{title}{failed ? <Notice tone="bad">{robinhoodChain.name} is not answering. This page keeps trying by itself.</Notice> : <PageLoading />}</>;

  const vault = VAULT_ADDRESS;
  const market = data.credits[credit];
  const buying = side === "buy";
  const balance = buying ? data.usdg : market.balance;
  const unit = buying ? "USDG" : credit;
  const outUnit = buying ? credit : "USDG";
  const room = data.maxVaultUsdgCap > data.totalReserve ? data.maxVaultUsdgCap - data.totalReserve : 0n;
  const limit = data.maxMintPerTx < room ? data.maxMintPerTx : room;
  const most = buying && limit < balance ? limit : balance;
  const amount = parseAmount(text) === null ? null : parseUnits(text.trim(), 6);
  const typingProblem = text.trim() === "" ? null
    : amount === null ? "Enter a plain number with up to six decimals."
    : amount === 0n ? "Enter an amount above zero."
    : account && amount > balance ? `You have ${credits(fromUnits(balance))} ${unit}. Enter a smaller amount.`
    : buying && amount > limit ? (limit === 0n ? "The Vault has reached its limit for now, so it cannot create more credits." : `The Vault takes up to ${credits(fromUnits(limit))} USDG in one trade right now.`)
    : null;
  const estimate = amount && !typingProblem ? quoteTrade(market, side, amount, data.feeBps) : null;
  const tooSmall = estimate !== null && isTooSmall(estimate.out, Number(slippage));
  const problem = tooSmall ? "Amount too small after the fee. Enter a larger amount." : typingProblem;
  const quote = tooSmall ? null : estimate;
  const minimum = quote && minimumOut(quote.out, Number(slippage));
  const paused = buying && data.mintPaused;
  const fee = percent(Number(data.feeBps) / 100);

  const submit = () => {
    if (!account) return openWallet();
    if (!amount || !minimum || busy) return;
    setReceipt(null);
    setStep("Check your wallet");
    void run(async () => {
      try {
        setReceipt(await trade(vault, { side, token: market.token, amount, minimum, account }, setStep));
        setText("");
        return `${buying ? "Bought" : "Redeemed"}. The network confirmed your trade.`;
      } finally {
        await refresh();
      }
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
          <Choices legend="Buy or redeem" hideLegend options={SIDES} value={side} onChange={(value) => change(() => (setSide(value), setText("")))} />
          <CreditChoices legend="Credit" value={credit} onChange={pick} />
          <div>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <label htmlFor="amount" className="font-semibold">{buying ? "USDG to spend" : `${credit} to redeem`}</label>
              {account && <span className="text-sm text-muted">You have {credits(fromUnits(balance))} {unit}</span>}
            </div>
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <input id="amount" className="input !min-h-16 min-w-0 !text-3xl font-bold" inputMode="decimal" autoComplete="off" placeholder="0" value={text} disabled={busy} aria-invalid={Boolean(problem)} aria-describedby="amount-problem" onChange={(event) => change(() => setText(event.target.value))} />
              <button type="button" className="btn btn-quiet px-5" disabled={busy || !account || most === 0n} onClick={() => change(() => setText(formatUnits(most, 6)))}>Max</button>
            </div>
            <p id="amount-problem" className="mt-2 font-medium text-bad empty:hidden">{problem}</p>
          </div>
          <div className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 rounded-2xl border border-line bg-raised px-4 py-2">
            <span className="text-muted">You receive about</span>
            <span className="min-w-0 text-2xl font-bold break-all">{quote ? credits(fromUnits(quote.out)) : "0"} {outUnit}</span>
          </div>
          <Choices legend="Slippage limit" options={SLIPPAGE} value={slippage} onChange={(value) => change(() => setSlippage(value))} className="grid grid-cols-3 gap-2" />
          {quote && minimum !== null && (
            <dl className="border-t border-line pt-3">
              <Row label={`Vault fee (${fee})`}>{credits(fromUnits(quote.fee))} USDG</Row>
              <Row label="Minimum received" strong>{credits(fromUnits(minimum))} {outUnit}</Row>
            </dl>
          )}
          {paused && <Notice tone="warn">Buying is paused right now. You can still redeem.</Notice>}
          <p className="text-center text-sm text-muted">{fee} vault fee · Settles when the network confirms it</p>
          <button type="submit" className="btn btn-primary min-h-13 w-full text-lg" disabled={Boolean(account) && (busy || !minimum || paused)}>
            <BusyLabel busy={busy} working={step}>{account ? `${buying ? "Mint" : "Redeem"} ${credit} Credits` : "Connect Wallet to trade"}</BusyLabel>
          </button>
          <ActionNotice status={status} />
          {receipt && <ExternalLink href={explorerTx(receipt)} className="btn btn-quiet w-full">See it on Blockscout</ExternalLink>}
          {buying && <p className="text-sm text-muted">Your wallet may ask twice: first to allow this exact amount of USDG, then to make the trade. You also need a little ETH for the network fee.</p>}
        </form>

        <aside className="grid min-w-0 gap-8">
          {tiers}
          <Scoreboard strip />
          <section className="panel p-5">
            <h2 className="text-xl font-bold">{credit}</h2>
            <p className="mt-1 text-muted">{CREDITS[credit].gpu}. {CREDITS[credit].goodFor}.</p>
            <dl className="mt-3 divide-y divide-line">
              <Row label="Backing">{usd(backingOf(market), 4)}</Row>
              <Row label="USDG reserve">{usd(fromUnits(market.reserve))}</Row>
              <Row label="Credits in supply">{credits(fromUnits(market.supply))}</Row>
              {account && <Row label="You have">{credits(fromUnits(market.balance))} {credit}</Row>}
            </dl>
            <p className="mt-3 text-sm text-muted">Backing does not follow GPU rental prices. The amount of GPU time a credit buys does.</p>
            <Link href={`/gpu?credit=${credit}`} className="btn btn-quiet mt-4 w-full">Use {credit} for a GPU</Link>
            {failed && <p className="mt-3 text-sm text-warn">The network is slow to answer. These numbers may be out of date.</p>}
          </section>
        </aside>
      </div>
    </>
  );
}

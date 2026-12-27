"use client";

import { useState } from "react";
import { CREDITS } from "@/data/mockData";
import { credits, timeAgo, usdg } from "@/lib/format";
import { useAppState, useNow } from "@/lib/store";
import { ACTIVITY_TYPES, CREDIT_SYMBOLS, type ActivityType, type CreditSymbol } from "@/lib/types";
import { SampleScoreboard, TestnetScoreboard } from "../Scoreboard";
import { Choices, EmptyState, PageLoading, PageTitle, SampleTag } from "../ui";

const TYPE_LABELS: Record<ActivityType, string> = { mint: "Mint", redeem: "Redeem", swap: "Swap", rent: "Rent", refund: "Refund", seed: "Seed" };
const FILTERS = [{ value: "all", label: "All" }, ...ACTIVITY_TYPES.map((type) => ({ value: type, label: TYPE_LABELS[type] }))] as const;

export function ActivityView() {
  const state = useAppState();
  const now = useNow();
  const [type, setType] = useState<ActivityType | "all">("all");
  const [credit, setCredit] = useState<CreditSymbol | "all">("all");
  const [mineOnly, setMineOnly] = useState(false);
  const shown = state?.activity.filter((item) => (type === "all" || item.type === type) && (credit === "all" || item.credit === credit) && (!mineOnly || item.mine)) ?? [];
  const reset = () => {
    setType("all");
    setCredit("all");
    setMineOnly(false);
  };

  return (
    <>
      <PageTitle title="Activity">Every trade, rental, refund and pool top-up. New actions you take in this prototype show up here straight away.</PageTitle>
      <TestnetScoreboard />
      {state && <SampleScoreboard state={state} />}
      <div className="panel mb-6 grid gap-4 p-4 sm:p-6">
        <Choices legend="Type" options={FILTERS} value={type} onChange={setType} className="grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-2" />
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <label className="flex items-center gap-3 font-semibold">
            Credit
            <select className="input !w-auto" value={credit} onChange={(event) => setCredit(event.target.value as typeof credit)}>
              <option value="all">All credits</option>
              {CREDIT_SYMBOLS.map((symbol) => <option key={symbol} value={symbol}>{symbol} ({CREDITS[symbol].gpu})</option>)}
            </select>
          </label>
          <label className="flex min-h-11 items-center gap-3 font-semibold">
            <input type="checkbox" className="size-5 accent-coral" checked={mineOnly} onChange={(event) => setMineOnly(event.target.checked)} />
            Only my activity
          </label>
        </div>
      </div>
      {!state ? (
        <PageLoading />
      ) : (
        <>
          <div className="mb-3 flex items-center justify-between gap-3">
            <p role="status" className="text-muted">{shown.length} {shown.length === 1 ? "result" : "results"}</p>
            <SampleTag />
          </div>
          <div className="panel">
            {shown.length === 0 ? (
              <EmptyState title="Nothing matches these filters">
                <button type="button" className="btn btn-quiet mt-3" onClick={reset}>Clear filters</button>
              </EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {shown.map((item) => (
                  <li key={item.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 p-4 sm:grid-cols-[6rem_1fr_auto_7rem] sm:px-6">
                    <span className="font-bold">{TYPE_LABELS[item.type]}</span>
                    <span className="min-w-0 max-sm:order-last max-sm:col-span-2">
                      <span className="font-semibold">{item.credit}</span> <span className="text-muted">{item.detail}</span>
                      {item.mine && <span className="ml-2 rounded bg-ink px-1.5 py-0.5 text-xs font-bold text-page">You</span>}
                    </span>
                    <span className="text-right font-semibold">
                      {usdg(item.usdg)}
                      {item.credits !== null && <span className="block text-sm font-medium text-muted">{credits(item.credits)} {item.credit}</span>}
                    </span>
                    <time dateTime={new Date(item.at).toISOString()} className="text-sm text-muted max-sm:order-last max-sm:col-span-2 sm:text-right">{timeAgo(item.at, now)}</time>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <dl className="mt-6 grid gap-x-8 gap-y-2 text-sm text-muted sm:grid-cols-2">
            {[
              ["Mint", "New credits created at the Vault."],
              ["Redeem", "Credits returned to the Vault for USDG."],
              ["Swap", "A trade on Uniswap v3."],
              ["Rent", "A GPU was paid for."],
              ["Refund", "Money returned from escrow."],
              ["Seed", "Collected fees added to a trading pool."],
            ].map(([term, meaning]) => (
              <div key={term} className="flex gap-2"><dt className="font-bold text-ink">{term}</dt><dd>{meaning}</dd></div>
            ))}
          </dl>
        </>
      )}
    </>
  );
}

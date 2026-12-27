"use client";

import Link from "next/link";
import { useState } from "react";
import { ESCROW_ADDRESS, VAULT_ADDRESS, explorerTx, robinhoodChain } from "@/config/network";
import { CREDIT_SYMBOLS, type CreditSymbol } from "@/data/credits";
import { ACTIVITY_TYPES, readActivity, type ActivityType } from "@/lib/activity";
import { credits, fromUnits, timeAgo, usdg } from "@/lib/format";
import { useNow } from "@/lib/store";
import { shortAddress, useAuth } from "../auth";
import { Scoreboard } from "../Scoreboard";
import { Choices, EmptyState, ExternalLink, LiveTag, Notice, PageLoading, PageTitle } from "../ui";
import { useLive, useVault } from "../useVault";

const TYPE_LABELS: Record<ActivityType, string> = { mint: "Mint", redeem: "Redeem", reserve: "Reserve", start: "Start", settle: "Settle", refund: "Refund" };
const DETAILS: Record<ActivityType, string> = { mint: "bought credits", redeem: "redeemed credits", reserve: "locked a rental payment", start: "had their GPU start", settle: "settled a rental", refund: "was refunded" };
const FILTERS = [{ value: "all", label: "All" }, ...ACTIVITY_TYPES.map((type) => ({ value: type, label: TYPE_LABELS[type] }))] as const;
const isLive = Boolean(VAULT_ADDRESS ?? ESCROW_ADDRESS);

export function ActivityView() {
  const { address } = useAuth();
  const { data, failed } = useLive(isLive ? readActivity : null, "activity", 30_000);
  const vault = useVault().data;
  const now = useNow();
  const [type, setType] = useState<ActivityType | "all">("all");
  const [mineOnly, setMineOnly] = useState(false);
  const symbolOf = (token: string | null): CreditSymbol | null => CREDIT_SYMBOLS.find((symbol) => vault?.credits[symbol].token === token) ?? null;
  const shown = data?.filter((item) => (type === "all" || item.type === type) && (!mineOnly || item.account === address || item.operator === address)) ?? [];
  const reset = () => {
    setType("all");
    setMineOnly(false);
  };
  const title = <PageTitle title="Activity">Every trade and escrow payment, read straight from {robinhoodChain.name}.</PageTitle>;

  if (!isLive) {
    return (
      <>
        {title}
        <div className="panel">
          <EmptyState title="No onchain activity yet">
            <p>Trades and escrow payments appear here once the contracts are live. GPUs you rent from Texel and LATENS are in My GPUs.</p>
            <Link href="/portfolio" className="btn btn-primary mt-5">Open My GPUs</Link>
          </EmptyState>
        </div>
      </>
    );
  }
  return (
    <>
      {title}
      <Scoreboard />
      <div className="panel mb-6 grid gap-4 p-4 sm:p-6">
        <Choices legend="Type" options={FILTERS} value={type} onChange={setType} className="grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-2" />
        {address && (
          <label className="flex min-h-11 items-center gap-3 font-semibold">
            <input type="checkbox" className="size-5 accent-brand" checked={mineOnly} onChange={(event) => setMineOnly(event.target.checked)} />
            Only my activity
          </label>
        )}
      </div>
      {failed && <div className="mb-4"><Notice tone="warn">{data ? "This list could not be refreshed, so it may be out of date." : "Activity is not available right now. This page keeps trying."}</Notice></div>}
      {!data ? (
        !failed && <PageLoading />
      ) : (
        <>
          <div className="mb-3 flex items-center justify-between gap-3">
            <p role="status" className="text-muted">{shown.length} {shown.length === 1 ? "result" : "results"}</p>
            <LiveTag>Onchain</LiveTag>
          </div>
          <div className="panel">
            {data.length === 0 ? (
              <EmptyState title="Nothing has happened recently">New trades show up here within 30 seconds.</EmptyState>
            ) : shown.length === 0 ? (
              <EmptyState title="Nothing matches these filters">
                <button type="button" className="btn btn-quiet mt-3" onClick={reset}>Clear filters</button>
              </EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {shown.map((item) => (
                  <li key={item.key} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 p-4 sm:grid-cols-[6rem_1fr_auto_7rem_auto] sm:px-6">
                    <span className="font-bold">{TYPE_LABELS[item.type]}</span>
                    <span className="min-w-0 max-sm:order-last max-sm:col-span-2">
                      <span className="font-semibold" title={item.account}>{shortAddress(item.account)}</span> <span className="text-muted">{DETAILS[item.type]}</span>
                      {item.account === address && <span className="ml-2 pill">You</span>}
                    </span>
                    <span className="text-right font-semibold">
                      {item.type === "start" ? "" : usdg(fromUnits(item.usdg))}
                      {item.credits !== null && <span className="block text-sm font-medium text-muted">{credits(fromUnits(item.credits))} {symbolOf(item.token) ?? "credits"}</span>}
                    </span>
                    <time dateTime={new Date(item.at).toISOString()} className="text-sm text-muted max-sm:order-last sm:text-right">{timeAgo(item.at, now)}</time>
                    <ExternalLink href={explorerTx(item.hash)} className="text-link inline-flex min-h-11 min-w-11 items-center justify-end text-sm max-sm:order-last">View</ExternalLink>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </>
  );
}

"use client";

import type { ReactNode } from "react";
import { usdg } from "@/lib/format";
import { robinhoodTestnetChain } from "@/lib/testnet";
import { CREDIT_SYMBOLS, type ActivityType, type AppState } from "@/lib/types";
import { VAULT_ADDRESS, type ChainCredit } from "@/lib/vault";
import { Notice, SampleTag } from "./ui";
import { useVault } from "./useVault";

type Tile = readonly [label: string, value: string, note: string];

/** `strip` shows only the first four totals, for the Trade page. */
function Board({ title, tag, tiles, strip }: { title: string; tag: ReactNode; tiles: readonly Tile[]; strip?: boolean }) {
  return (
    <section aria-label={title} className={strip ? "" : "mb-8"}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className={`${strip ? "text-xl" : "text-2xl"} font-bold`}>{title}</h2>
        {tag}
      </div>
      <dl className={`grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line ${strip ? "" : "lg:grid-cols-3"}`}>
        {(strip ? tiles.slice(0, 4) : tiles).map(([label, value, note]) => (
          <div key={label} className={`min-w-0 bg-surface p-4 last:odd:col-span-2 ${strip ? "" : "sm:p-5"}`}>
            <dt className="text-sm text-muted">{label}</dt>
            <dd className={`mt-0.5 font-bold break-words ${strip ? "text-xl" : "text-2xl"}`}>{value}</dd>
            <dd className="text-sm text-muted">{note}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Uses the running totals, because the list on this page only keeps the most recent entries. */
export function SampleScoreboard({ state, strip }: { state: AppState; strip?: boolean }) {
  const tile = (label: string, type: ActivityType, note: string): Tile => {
    const { count, usdg: sum } = state.totals[type];
    return [label, String(count), `${usdg(sum)} ${note}`];
  };
  const waiting = CREDIT_SYMBOLS.reduce((sum, symbol) => sum + state.vaults[symbol].feesAccrued, 0);
  return (
    <Board
      strip={strip}
      title="Live scoreboard"
      tag={<SampleTag />}
      tiles={[
        tile("Credit mints", "mint", "paid in"),
        tile("Credit redemptions", "redeem", "paid out"),
        tile("Swaps", "swap", "traded"),
        tile("GPU rentals", "rent", "paid"),
        tile("Refunds", "refund", "returned"),
        ["Fees waiting", usdg(waiting), "to be added to the pools"],
      ]}
    />
  );
}

/** All-time totals counted by the Vault itself. Shown only when a Vault is deployed. */
export function TestnetScoreboard({ strip }: { strip?: boolean }) {
  const { data, failed } = useVault();
  if (!VAULT_ADDRESS) return null;
  if (!data) {
    if (failed) return <div className="mb-6"><Notice tone="warn">The testnet totals are not available right now. This page keeps trying.</Notice></div>;
    return <div role="status" className="mb-6 h-44 animate-pulse rounded-2xl bg-sunken"><span className="sr-only">Loading testnet totals</span></div>;
  }
  const sum = (key: keyof ChainCredit) => CREDIT_SYMBOLS.reduce((all, symbol) => all + data.credits[symbol][key], 0n);
  const money = (key: keyof ChainCredit) => usdg(Number(sum(key)) / 1e6).replace("USDG", "tUSDG");
  return (
    <Board
      strip={strip}
      title="Testnet scoreboard"
      tag={<span className="text-sm font-semibold text-muted">Live from {robinhoodTestnetChain.name}. Test money only.</span>}
      tiles={[
        ["Trades", String(sum("buys") + sum("sells")), "since the Vault was deployed"],
        ["Buys", String(sum("buys")), `${money("usdgIn")} paid in`],
        ["Sells", String(sum("sells")), `${money("usdgOut")} paid out`],
        ["Reserves", money("reserve"), "backing every credit"],
        ["Vault fees", money("fees"), "collected so far"],
      ]}
    />
  );
}

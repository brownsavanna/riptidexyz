"use client";

import type { ReactNode } from "react";
import { usdg } from "@/lib/format";
import { robinhoodTestnetChain } from "@/lib/testnet";
import { CREDIT_SYMBOLS, type ActivityType, type AppState } from "@/lib/types";
import { VAULT_ADDRESS, type ChainCredit } from "@/lib/vault";
import { Notice, SampleTag } from "./ui";
import { useVault } from "./useVault";

type Tile = readonly [label: string, value: string, note: string];

function Board({ title, tag, tiles }: { title: string; tag: ReactNode; tiles: readonly Tile[] }) {
  return (
    <section aria-label={title} className="panel mb-6 p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-2xl font-bold">{title}</h2>
        {tag}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-5 lg:grid-cols-3">
        {tiles.map(([label, value, note]) => (
          <div key={label} className="min-w-0">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-0.5 text-2xl font-extrabold break-words">{value}</dd>
            <dd className="text-sm text-muted">{note}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Counts exactly what the list on this page holds, so the two always agree. */
export function SampleScoreboard({ state }: { state: AppState }) {
  const tile = (label: string, type: ActivityType, note: string): Tile => {
    const items = state.activity.filter((item) => item.type === type);
    return [label, String(items.length), `${usdg(items.reduce((sum, item) => sum + item.usdg, 0))} ${note}`];
  };
  const waiting = CREDIT_SYMBOLS.reduce((sum, symbol) => sum + state.vaults[symbol].feesAccrued, 0);
  return (
    <Board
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
export function TestnetScoreboard() {
  const { data, failed } = useVault();
  if (!VAULT_ADDRESS) return null;
  if (!data) {
    if (failed) return <div className="mb-6"><Notice tone="warn">The testnet totals are not available right now. This page keeps trying.</Notice></div>;
    return <div role="status" className="mb-6 h-44 animate-pulse rounded-lg bg-sunken"><span className="sr-only">Loading testnet totals</span></div>;
  }
  const sum = (key: keyof ChainCredit) => CREDIT_SYMBOLS.reduce((all, symbol) => all + data.credits[symbol][key], 0n);
  const money = (key: keyof ChainCredit) => usdg(Number(sum(key)) / 1e6).replace("USDG", "tUSDG");
  return (
    <Board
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

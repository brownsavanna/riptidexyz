"use client";

import { VAULT_ADDRESS } from "@/config/network";
import { CREDIT_SYMBOLS } from "@/data/credits";
import { fromUnits, usdg } from "@/lib/format";
import type { ChainCredit } from "@/lib/vault";
import { LiveTag, Notice } from "./ui";
import { useVault } from "./useVault";

type Tile = readonly [label: string, value: string, note: string];

/** All-time totals counted by the Vault itself. `strip` shows only the first four, for the Trade page. */
export function Scoreboard({ strip }: { strip?: boolean }) {
  const { data, failed } = useVault();
  if (!VAULT_ADDRESS) return null;
  if (!data) {
    if (failed) return <div className="mb-6"><Notice tone="warn">The Vault&apos;s totals are not available right now. This page keeps trying.</Notice></div>;
    return <div role="status" className="mb-6 h-44 animate-pulse rounded-2xl bg-sunken"><span className="sr-only">Loading the Vault&apos;s totals</span></div>;
  }
  const sum = (key: "buys" | "sells" | "usdgIn" | "usdgOut" | "fees" | "reserve") => CREDIT_SYMBOLS.reduce((all, symbol) => all + (data.credits[symbol] as ChainCredit)[key], 0n);
  const money = (key: Parameters<typeof sum>[0]) => usdg(fromUnits(sum(key)));
  const tiles: Tile[] = [
    ["Trades", String(sum("buys") + sum("sells")), "since the Vault opened"],
    ["Credit mints", String(sum("buys")), `${money("usdgIn")} paid in`],
    ["Redemptions", String(sum("sells")), `${money("usdgOut")} paid out`],
    ["Reserves", money("reserve"), "backing every credit"],
    ["Fees", money("fees"), "charged since the Vault opened"],
  ];
  return (
    <section aria-label="Live scoreboard" className={strip ? "" : "mb-8"}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className={`${strip ? "text-xl" : "text-2xl"} font-bold`}>Live scoreboard</h2>
        <LiveTag>Onchain</LiveTag>
      </div>
      <dl className={`grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line ${strip ? "" : "lg:grid-cols-5"}`}>
        {(strip ? tiles.slice(0, 4) : tiles).map(([label, value, note]) => (
          <div key={label} className={`min-w-0 bg-surface p-4 ${strip ? "" : "last:odd:col-span-2 lg:last:odd:col-span-1 sm:p-5"}`}>
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-0.5 text-xl font-bold break-words">{value}</dd>
            <dd className="text-sm text-muted">{note}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

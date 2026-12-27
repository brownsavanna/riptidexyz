"use client";

import Link from "next/link";
import { useState } from "react";
import { SITE } from "@/config/site";
import { CREDITS, averageRentalPrice, rentalPriceHistory } from "@/data/mockData";
import { signedPercent, usd } from "@/lib/format";
import { backing, gpuMinutesPerCredit } from "@/lib/math";
import { useAppState } from "@/lib/store";
import { CREDIT_SYMBOLS, type CreditSymbol } from "@/lib/types";
import { PriceChart } from "../PriceChart";
import { CreditChoices, PageLoading, SampleTag } from "../ui";

function monthChange(credit: CreditSymbol): number {
  const prices = rentalPriceHistory(credit);
  return ((prices.at(-1) ?? 0) / (prices[0] ?? 1) - 1) * 100;
}

export function DashboardView() {
  const state = useAppState();
  const [selected, setSelected] = useState<CreditSymbol>("SURGE");
  const info = CREDITS[selected];
  const change = monthChange(selected);

  return (
    <>
      <div className="mb-10 grid gap-6">
        <div>
          <h1 className="max-w-3xl text-4xl leading-[1.02] font-extrabold sm:text-6xl">On-chain GPU power, ready in one click.</h1>
          <p className="mt-5 max-w-3xl text-xl leading-relaxed font-medium">
            {SITE.name} lets humans and AI agents rent GPUs in one click using dollar-backed compute credits, with escrow deposits that automatically refund you if a GPU fails.
          </p>
          <p className="mt-3 max-w-3xl text-lg leading-relaxed text-muted">
            Buy H100, H200, B200, A100 and L40S credits, each backed by its own reserve of USDG, a digital dollar. Swap them back for USDG whenever you like, or use them to launch a GPU. Planned for Robinhood Chain.
          </p>
        </div>
        <div className="grid gap-3 sm:flex sm:flex-wrap">
          <Link href="/gpu" className="btn btn-primary px-6">Redeem for GPU</Link>
          <Link href="/trade" className="btn btn-quiet px-6">Trade credits</Link>
          <Link href="/docs#api" className="btn btn-quiet px-6">Connect an AI agent</Link>
        </div>
      </div>

      <section className="panel p-4 sm:p-6" aria-labelledby="price-heading">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <h2 id="price-heading" className="text-2xl font-bold">GPU rental prices</h2>
          <SampleTag />
        </div>
        <CreditChoices legend="Choose a GPU" value={selected} onChange={setSelected} />
        <div className="mt-6 grid gap-6 md:grid-cols-[13rem_1fr]">
          <dl className="grid grid-cols-2 content-start gap-5 md:grid-cols-1">
            <div>
              <dt className="text-muted">{info.gpu}, average per hour</dt>
              <dd className="mt-1 text-4xl font-extrabold">{usd(averageRentalPrice(selected))}</dd>
            </div>
            <div>
              <dt className="text-muted">30-day change</dt>
              <dd className="mt-1 text-2xl font-bold">{signedPercent(change)}</dd>
            </div>
          </dl>
          <PriceChart key={selected} prices={rentalPriceHistory(selected)} label={`${info.gpu} rental price over 30 days`} />
        </div>
      </section>

      <section className="my-10 border-l-4 border-coral pl-5" aria-label="How backing works">
        <p className="max-w-3xl text-2xl leading-snug font-bold">Backing does not follow GPU rental prices. The amount of GPU time a credit buys does.</p>
        <p className="mt-3 max-w-3xl text-muted">Backing is the USDG in a credit&apos;s reserve divided by the credits in supply. If rental prices fall, the same credit buys more time.</p>
      </section>

      <section aria-labelledby="credits-heading">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 id="credits-heading" className="text-2xl font-bold">All five credits</h2>
          <SampleTag />
        </div>
        {!state ? (
          <PageLoading />
        ) : (
          <table className="panel block w-full md:table">
            <thead className="sr-only md:not-sr-only md:table-header-group">
              <tr className="border-b border-line text-left text-sm text-muted">
                {["Credit", "Backing", "GPU time per credit", "USDG reserve", "30-day rental change"].map((heading, index) => (
                  <th key={heading} scope="col" className={`px-5 py-3 font-semibold ${index ? "md:text-right" : ""}`}>{heading}</th>
                ))}
              </tr>
            </thead>
            <tbody className="block md:table-row-group">
              {CREDIT_SYMBOLS.map((symbol) => {
                const vault = state.vaults[symbol];
                const value = backing(vault);
                const cells = [
                  ["Backing", usd(value, 4)],
                  ["GPU time per credit", `${gpuMinutesPerCredit(value, averageRentalPrice(symbol)).toFixed(1)} min`],
                  ["USDG reserve", usd(vault.reserve, 0)],
                  ["30-day rental change", signedPercent(monthChange(symbol))],
                ] as const;
                return (
                  <tr key={symbol} className="grid grid-cols-2 gap-x-4 gap-y-3 border-b border-line p-4 last:border-0 md:table-row md:p-0">
                    <th scope="row" className="col-span-2 text-left md:px-5 md:py-4">
                      <span className="text-lg font-extrabold">{symbol}</span> <span className="ml-1 font-medium text-muted">{CREDITS[symbol].gpu}</span>
                    </th>
                    {cells.map(([label, text]) => (
                      <td key={label} className="font-semibold md:px-5 md:py-4 md:text-right">
                        <span className="block text-sm font-medium text-muted md:hidden">{label}</span>
                        {text}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p className="mt-3 text-sm text-muted">GPU time uses the average of the sample operator prices. It does not include the redeem fee or the reservation fee.</p>
      </section>
    </>
  );
}

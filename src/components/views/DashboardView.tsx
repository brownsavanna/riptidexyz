"use client";

import Link from "next/link";
import { useState } from "react";
import { SITE } from "@/config/site";
import { CREDITS, averageRentalPrice, rentalPriceHistory } from "@/data/mockData";
import { signedPercent, usd } from "@/lib/format";
import { backing, gpuMinutesPerCredit } from "@/lib/math";
import { useAppState } from "@/lib/store";
import { CREDIT_SYMBOLS, type CreditSymbol } from "@/lib/types";
import { PipelineArt } from "../PipelineArt";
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
      <div className="grid items-center gap-10 pb-10 lg:grid-cols-[1fr_1.15fr] lg:gap-6">
        <div>
          <h1 className="text-[2.75rem] leading-[1.02] font-bold sm:text-6xl">
            Rent GPUs with <span className="whitespace-nowrap text-accent">dollar-backed</span> credits.
          </h1>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-muted sm:text-xl">Instant H100 &amp; H200 compute on Robinhood Chain, settled in USDG.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/gpu" className="btn btn-dark min-h-12 px-6">
              <span className="size-2 rounded-full bg-petal" aria-hidden="true" />
              Launch a GPU
            </Link>
            <Link href="/trade" className="btn btn-soft min-h-12 px-6">Trade Credits</Link>
          </div>
          <p className="mt-6 text-sm text-muted">A prototype with sample data. Planned for Robinhood Chain.</p>
        </div>
        <PipelineArt className="mx-auto h-auto w-full max-w-xl lg:max-w-none" />
      </div>

      <ul className="mb-20 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line lg:grid-cols-5" aria-label="Compute credits">
        {CREDIT_SYMBOLS.map((symbol) => (
          <li key={symbol} className="last:col-span-2 lg:last:col-span-1">
            <Link href={`/trade?credit=${symbol}`} className="flex min-h-16 items-center justify-center gap-2.5 bg-surface px-3 font-semibold whitespace-nowrap transition-colors hover:bg-raised focus-visible:-outline-offset-3">
              <span className="size-2 rounded-full bg-brand" aria-hidden="true" />
              <span>{symbol} <span className="font-medium text-muted">· {CREDITS[symbol].gpu}</span></span>
            </Link>
          </li>
        ))}
      </ul>

      <section className="panel-lift p-4 sm:p-8" aria-labelledby="price-heading">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <h2 id="price-heading" className="text-2xl font-bold">GPU rental prices</h2>
          <SampleTag />
        </div>
        <CreditChoices legend="Choose a GPU" value={selected} onChange={setSelected} />
        <div className="mt-6 grid gap-6 md:grid-cols-[13rem_1fr]">
          <dl className="grid grid-cols-2 content-start gap-5 md:grid-cols-1">
            <div>
              <dt className="text-muted">{info.gpu}, average per hour</dt>
              <dd className="mt-1 text-4xl font-bold">{usd(averageRentalPrice(selected))}</dd>
            </div>
            <div>
              <dt className="text-muted">30-day change</dt>
              <dd className="mt-1 text-2xl font-bold">{signedPercent(change)}</dd>
            </div>
          </dl>
          <PriceChart key={selected} prices={rentalPriceHistory(selected)} label={`${info.gpu} rental price over 30 days`} />
        </div>
      </section>

      <div className="my-20 grid gap-10 md:grid-cols-2 md:gap-14">
        <section aria-labelledby="about-heading">
          <h2 id="about-heading" className="text-2xl font-bold sm:text-3xl">One click, for people and AI agents</h2>
          <p className="mt-4 leading-relaxed text-muted">
            {SITE.name} lets humans and AI agents rent GPUs in one click using dollar-backed compute credits, with escrow deposits that automatically refund you if a GPU fails.
          </p>
          <Link href="/docs#api" className="btn btn-quiet mt-5">Connect an AI agent</Link>
        </section>
        <section aria-labelledby="backing-heading">
          <h2 id="backing-heading" className="text-2xl font-bold sm:text-3xl">Backed by USDG, a digital dollar</h2>
          <p className="mt-4 font-semibold">Backing does not follow GPU rental prices. The amount of GPU time a credit buys does.</p>
          <p className="mt-2 leading-relaxed text-muted">Backing is the USDG in a credit&apos;s reserve divided by the credits in supply. If rental prices fall, the same credit buys more time. You can swap credits back for USDG whenever you like.</p>
        </section>
      </div>

      <section aria-labelledby="credits-heading">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 id="credits-heading" className="text-2xl font-bold">All five credits</h2>
          <SampleTag />
        </div>
        {!state ? (
          <PageLoading />
        ) : (
          <div className="panel overflow-hidden">
          <table className="block w-full md:table">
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
                      <span className="text-lg font-bold">{symbol}</span> <span className="ml-1 font-medium text-muted">{CREDITS[symbol].gpu}</span>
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
          </div>
        )}
        <p className="mt-3 text-sm text-muted">GPU time uses the average of the sample operator prices. It does not include the redeem fee or the reservation fee.</p>
      </section>
    </>
  );
}

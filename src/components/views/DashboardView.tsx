"use client";

import Link from "next/link";
import { useState } from "react";
import { SITE } from "@/config/site";
import { VAULT_ADDRESS, robinhoodChain } from "@/config/network";
import { CREDITS, CREDIT_SYMBOLS, type CreditSymbol } from "@/data/credits";
import { fromUnits, usd } from "@/lib/format";
import { cheapest } from "@/lib/offers";
import { backingOf } from "@/lib/vault";
import { OfferNotes } from "../OfferNotes";
import { PipelineArt } from "../PipelineArt";
import { CreditChoices, EmptyState, LiveTag, PageLoading, ProviderBadge } from "../ui";
import { useOffers, useVault } from "../useVault";

const SHOWN = 6;

export function DashboardView() {
  const { data, failed } = useOffers();
  const vault = useVault().data;
  const [selected, setSelected] = useState<CreditSymbol>("SURGE");
  const offers = data?.offers.filter(({ sku, available }) => sku === selected && available) ?? [];

  return (
    <>
      <div className="grid items-center gap-10 pb-10 lg:grid-cols-[1fr_1.15fr] lg:gap-6">
        <div>
          <h1 className="text-[2.75rem] leading-[1.02] font-bold sm:text-6xl">
            Rent GPUs with <span className="whitespace-nowrap text-accent">dollar-backed</span> credits.
          </h1>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-muted sm:text-xl">H100 &amp; H200 compute on {robinhoodChain.name}, settled in USDG.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/gpu" className="btn btn-dark min-h-12 px-6">
              <span className="size-2 rounded-full bg-petal" aria-hidden="true" />
              Launch a GPU
            </Link>
            <Link href="/trade" className="btn btn-soft min-h-12 px-6">Trade Credits</Link>
          </div>
          <p className="mt-6 text-sm text-muted">GPUs from Texel and LATENS. Paid from your own wallet.</p>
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
          <h2 id="price-heading" className="text-2xl font-bold">GPUs you can rent now</h2>
          {data && <LiveTag>Live prices</LiveTag>}
        </div>
        <CreditChoices legend="Choose a GPU" value={selected} onChange={setSelected} />
        <div className="mt-6 grid gap-4">
          <OfferNotes data={data} failed={failed} />
          {!data && !failed && <PageLoading />}
          {data && offers.length === 0 && <EmptyState title={`No ${CREDITS[selected].gpu} is free right now`}>Prices and availability update every 30 seconds.</EmptyState>}
          {offers.length > 0 && (
            <ul className="divide-y divide-line">
              {offers.slice(0, SHOWN).map((offer) => (
                <li key={`${offer.provider}:${offer.id}`} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-3 sm:grid-cols-[1fr_7rem_8rem_auto]">
                  <span className="min-w-0">
                    <span className="mr-2 font-bold">{offer.gpuModel}</span>
                    <ProviderBadge provider={offer.provider} />
                    {offer.region && <span className="block text-sm text-muted">{offer.region}</span>}
                  </span>
                  <span className="text-muted max-sm:hidden">{offer.vramGb ? `${offer.vramGb} GB` : ""}</span>
                  <span className="text-right font-bold sm:text-left">{usd(offer.pricePerHourUsd)} <span className="font-medium text-muted">/ hour</span></span>
                  <Link href={`/gpu?credit=${selected}&offer=${encodeURIComponent(offer.id)}`} className="btn btn-quiet max-sm:col-span-2" aria-label={`Rent ${offer.gpuModel} from ${offer.provider === "texel" ? "Texel" : "LATENS"} for ${usd(offer.pricePerHourUsd)} an hour`}>Rent</Link>
                </li>
              ))}
            </ul>
          )}
          {offers.length > SHOWN && <Link href={`/gpu?credit=${selected}`} className="btn btn-soft justify-self-start">See all {offers.length}</Link>}
        </div>
      </section>

      <div className="my-20 grid gap-10 md:grid-cols-2 md:gap-14">
        <section aria-labelledby="about-heading">
          <h2 id="about-heading" className="text-2xl font-bold sm:text-3xl">For people and AI agents</h2>
          <p className="mt-4 leading-relaxed text-muted">
            {SITE.name} shows live GPUs from Texel and LATENS side by side. Pick one, approve the exact price in your wallet, and connect over SSH. Agents do the same through one API.
          </p>
          <Link href="/docs#api" className="btn btn-quiet mt-5">Connect an AI agent</Link>
        </section>
        <section aria-labelledby="backing-heading">
          <h2 id="backing-heading" className="text-2xl font-bold sm:text-3xl">Backed by USDG, a digital dollar</h2>
          <p className="mt-4 font-semibold">Backing does not follow GPU rental prices. The amount of GPU time a credit buys does.</p>
          <p className="mt-2 leading-relaxed text-muted">Backing is the USDG in a credit&apos;s reserve divided by the credits in supply. If rental prices fall, the same credit buys more time. You can redeem credits for USDG at any time, even if buying is paused.</p>
        </section>
      </div>

      <section aria-labelledby="credits-heading">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 id="credits-heading" className="text-2xl font-bold">All five credits</h2>
          {(data || vault) && <LiveTag />}
        </div>
        <div className="panel overflow-hidden">
          <table className="block w-full md:table">
            <thead className="sr-only md:not-sr-only md:table-header-group">
              <tr className="border-b border-line text-left text-sm text-muted">
                {["Credit", "Cheapest GPU per hour", "Backing", "GPU time per credit", "USDG reserve"].map((heading, index) => (
                  <th key={heading} scope="col" className={`px-5 py-3 font-semibold ${index ? "md:text-right" : ""}`}>{heading}</th>
                ))}
              </tr>
            </thead>
            <tbody className="block md:table-row-group">
              {CREDIT_SYMBOLS.map((symbol) => {
                const best = data && cheapest(data.offers, symbol);
                const backing = vault && backingOf(vault.credits[symbol]);
                const cells = [
                  ["Cheapest GPU per hour", best ? usd(best.pricePerHourUsd) : data ? "None free" : "–"],
                  ["Backing", backing ? usd(backing, 4) : VAULT_ADDRESS ? "–" : "Not open yet"],
                  ["GPU time per credit", backing && best ? `${((backing / best.pricePerHourUsd) * 60).toFixed(1)} min` : "–"],
                  ["USDG reserve", vault ? usd(fromUnits(vault.credits[symbol].reserve)) : "–"],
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
        <p className="mt-3 text-sm text-muted">GPU time uses the cheapest GPU that is free now, before the redeem fee.</p>
      </section>
    </>
  );
}

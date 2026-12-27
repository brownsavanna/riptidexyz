"use client";

import Link from "next/link";
import { VAULT_ADDRESS, explorerAddress, robinhoodChain } from "@/config/network";
import { CREDITS, CREDIT_SYMBOLS } from "@/data/credits";
import { credits, fromUnits, percent, usd, usdg } from "@/lib/format";
import { backingOf } from "@/lib/vault";
import { EmptyState, ExternalLink, LiveTag, Notice, PageLoading, PageTitle, Row } from "../ui";
import { useVault } from "../useVault";

export function LiquidityView() {
  const { data, failed } = useVault();
  const title = <PageTitle title="Reserves">The USDG behind every credit, read straight from the Vault. Nobody, including the owner, can take it out without redeeming credits.</PageTitle>;
  if (!VAULT_ADDRESS) {
    return (
      <>
        {title}
        <div className="panel">
          <EmptyState title="The Vault is not live yet">
            <p>Its reserves appear here as soon as it opens on {robinhoodChain.name}.</p>
            <Link href="/gpu" className="btn btn-primary mt-5">See live GPUs</Link>
          </EmptyState>
        </div>
      </>
    );
  }
  if (!data) return <>{title}{failed ? <Notice tone="bad">{robinhoodChain.name} is not answering. This page keeps trying by itself.</Notice> : <PageLoading />}</>;
  return (
    <>
      {title}
      {failed && <div className="mb-6"><Notice tone="warn">The network is slow to answer. These numbers may be out of date.</Notice></div>}
      <div className="panel-lift mb-8 grid gap-6 p-5 sm:grid-cols-3 sm:p-8">
        {[
          ["Total reserves", usdg(fromUnits(data.totalReserve))],
          ["Vault limit", usdg(fromUnits(data.maxVaultUsdgCap))],
          ["Most per purchase", usdg(fromUnits(data.maxMintPerTx))],
        ].map(([label, value]) => (
          <div key={label}>
            <p className="text-muted">{label}</p>
            <p className="mt-1 text-2xl font-bold break-words">{value}</p>
          </div>
        ))}
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold">Each credit</h2>
        <LiveTag>Onchain</LiveTag>
      </div>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {CREDIT_SYMBOLS.map((symbol) => {
          const credit = data.credits[symbol];
          return (
            <section key={symbol} className="panel p-5" aria-label={symbol}>
              <h3 className="text-xl font-bold">{symbol} <span className="text-base font-medium text-muted">{CREDITS[symbol].gpu}</span></h3>
              <dl className="mt-3 divide-y divide-line">
                <Row label="Reserve">{usd(fromUnits(credit.reserve))}</Row>
                <Row label="In supply">{credits(fromUnits(credit.supply))}</Row>
                <Row label="Backing">{usd(backingOf(credit), 4)}</Row>
                <Row label="Fees kept">{usdg(fromUnits(credit.fees))}</Row>
              </dl>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <Link href={`/trade?credit=${symbol}`} className="btn btn-soft">Trade</Link>
                <ExternalLink href={explorerAddress(credit.token)} className="btn btn-quiet">Token</ExternalLink>
              </div>
            </section>
          );
        })}
      </div>
      <p className="mt-6 max-w-3xl leading-relaxed text-muted">
        Each trade pays a {percent(Number(data.feeBps) / 100)} fee, which stays in that credit&apos;s reserve and slowly raises its backing. The fee can never go above 2%.
      </p>
    </>
  );
}

"use client";

import Link from "next/link";
import { useCallback, useState, type ReactNode } from "react";
import type { Address } from "viem";
import { ESCROW_ADDRESS, PROVIDERS, VAULT_ADDRESS, explorerTx, robinhoodChain } from "@/config/network";
import { CREDITS, CREDIT_SYMBOLS } from "@/data/credits";
import { leaveEscrow, readEscrow, type EscrowRental } from "@/lib/activity";
import { credits, duration, fromUnits, minutesLabel, timeAgo, usd, usdg } from "@/lib/format";
import { endTexel, fetchStatus, finishLatens, refundLatens, type RentalStatus } from "@/lib/launch";
import { useRentals, type SavedRental } from "@/lib/rentals";
import { useAction, useNow } from "@/lib/store";
import { backingOf } from "@/lib/vault";
import { shortAddress, useAuth } from "../auth";
import { ActionNotice, BusyLabel, EmptyState, ExternalLink, LiveTag, Modal, Notice, PageLoading, PageTitle, ProviderBadge, Row } from "../ui";
import { useLive, useUsdg, useVault } from "../useVault";

const REFUND_AFTER_MS = 30 * 60_000;
const SETTLE_TIMEOUT_MS = 60 * 24 * 60 * 60_000;

function CopyField({ label, value }: { label: string; value: string }) {
  const [result, setResult] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setResult("Copied");
    } catch {
      setResult("Select the text to copy it");
    }
  };
  return (
    <div>
      <p className="mb-1 text-sm text-muted">{label}</p>
      <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
        <code className="flex min-h-11 items-center rounded-2xl bg-sunken px-3 py-2 font-mono text-sm break-all select-all">{value}</code>
        <button type="button" className="btn btn-quiet" onClick={() => void copy()}>{result === "Copied" ? "Copied" : "Copy"}</button>
      </div>
      <p role="status" className={result && result !== "Copied" ? "mt-1 text-sm text-muted" : "sr-only"}>{result}</p>
    </div>
  );
}

function Facts({ facts }: { facts: readonly (readonly [string, ReactNode])[] }) {
  return (
    <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
      {facts.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-sm text-muted">{label}</dt>
          <dd className="text-lg font-bold break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function RentalCard({ rental }: { rental: SavedRental }) {
  const now = useNow();
  const { status, busy, run } = useAction();
  const [step, setStep] = useState("");
  const [confirming, setConfirming] = useState(false);
  const read = useCallback(() => fetchStatus(rental), [rental]);
  const over = rental.createdAt + rental.minutes * 60_000 + 24 * 60 * 60_000 < now;
  const live = useLive<RentalStatus>(rental.id && !rental.refund && !over ? read : null, `${rental.key}:${rental.id}`, 20_000);
  const { name, site } = PROVIDERS[rental.provider];
  const refundAt = rental.createdAt + REFUND_AFTER_MS;
  const details = live.data;
  const ended = /^(ended|terminated|stopped|expired|failed|refunded)$/i.test(details?.state ?? "");
  const act = (label: string, action: () => Promise<string>) => {
    setStep(label);
    void run(action);
  };

  return (
    <article className="panel grid gap-4 p-4 sm:p-6" aria-label={`${rental.gpuModel} from ${name}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex flex-wrap items-center gap-2 text-xl font-bold">{rental.gpuModel} <ProviderBadge provider={rental.provider} /></h3>
          <p className="text-muted">{minutesLabel(rental.minutes)}, started {timeAgo(rental.createdAt, now).toLowerCase()}</p>
        </div>
        <span className="pill capitalize">{rental.refund ? "Refunded" : over ? "Finished" : !rental.id ? "Not confirmed" : (details?.state ?? "Checking")}</span>
      </div>
      <Facts
        facts={[
          ["Paid", usdg(fromUnits(rental.paid))],
          ["Paid time left", rental.refund || ended || over ? "None" : details?.secondsLeft != null ? duration(details.secondsLeft * 1_000) : "–"],
          ["Payment", rental.payment ? <ExternalLink href={explorerTx(rental.payment.hash)} className="text-link inline-flex min-h-11 min-w-11 items-center text-base">Blockscout</ExternalLink> : "Signed for Texel"],
        ]}
      />
      {!rental.refund && !ended && !over && details?.ssh && <CopyField label="Connect from a terminal" value={details.ssh} />}
      {!rental.refund && !ended && !over && details?.ssh && details.jupyter && (
        <>
          <CopyField label={`Jupyter: run this, then open http://localhost:${details.jupyter.port}`} value={`${details.ssh} -N -L ${details.jupyter.port}:localhost:${details.jupyter.port}`} />
          <CopyField label="Jupyter token" value={details.jupyter.token} />
        </>
      )}
      {rental.id && !rental.refund && !ended && !over && details && !details.ssh && <Notice tone="warn">{name} is getting your GPU ready. This usually takes a few minutes.</Notice>}
      {live.failed && <Notice tone="warn">{name} is not answering, so this may be out of date. This page keeps trying.</Notice>}
      {rental.refund && <Notice tone="good">Your whole payment came back to your wallet. <ExternalLink href={explorerTx(rental.refund)}>See it on Blockscout</ExternalLink></Notice>}

      {rental.payment && !rental.refund && !rental.id && (
        <>
          <Notice tone="warn">Your payment is in LATENS&apos; escrow, but the GPU was not confirmed. Try again, or take the payment back {now < refundAt ? `in ${duration(refundAt - now)}` : "now"} if none arrives.</Notice>
          <div className="grid gap-2 sm:flex">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => act("Asking LATENS", async () => (await finishLatens(rental), "Your GPU is starting."))}>Try again</button>
          </div>
        </>
      )}
      {rental.payment && !rental.refund && now >= refundAt && !details?.ssh && !over && (
        <button type="button" className="btn btn-quiet sm:justify-self-start" disabled={busy} onClick={() => act("Check your wallet", async () => (await refundLatens(rental), "Your payment came back to your wallet."))}>Take my payment back</button>
      )}
      {rental.provider === "texel" && rental.id && !ended && !over && (
        <button type="button" className="btn btn-quiet sm:justify-self-start" disabled={busy} onClick={() => setConfirming(true)}>End this rental</button>
      )}
      {busy && <p role="status" className="flex items-center gap-2 text-muted"><BusyLabel busy working={step}>{null}</BusyLabel></p>}
      <ActionNotice status={status} />
      {rental.id && <p className="text-sm break-all text-muted">Rental id: {rental.id}. Need help with this GPU? Contact <ExternalLink href={site}>{name}</ExternalLink>.</p>}

      <Modal open={confirming} title="End this rental?" onClose={() => setConfirming(false)}>
        <p>The GPU stops at once and everything on it is deleted. Copy your work off first.</p>
        <p className="mt-2 text-muted">Time you did not use stays with your wallet as Texel credits. You can use or refund them at texel.run.</p>
        <div className="mt-5 grid gap-2">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setConfirming(false);
              act("Ending", async () => {
                await endTexel(rental);
                await live.refresh();
                return "This rental has ended.";
              });
            }}
          >
            End rental
          </button>
          <button type="button" className="btn btn-quiet" onClick={() => setConfirming(false)}>Keep it running</button>
        </div>
      </Modal>
    </article>
  );
}

function EscrowCard({ rental, account, refresh }: { rental: EscrowRental; account: Address; refresh: () => Promise<void> }) {
  const now = useNow();
  const { status, busy, run } = useAction();
  const renting = rental.renter === account;
  const forgotten = rental.state === "Active" && now > rental.startedAt + SETTLE_TIMEOUT_MS;
  const act = (action: Parameters<typeof leaveEscrow>[1], done: string) =>
    void run(async () => {
      await leaveEscrow(account, action);
      await refresh();
      return done;
    });
  return (
    <article className="panel grid gap-4 p-4 sm:p-6" aria-label={`Escrow rental ${rental.id.slice(0, 10)}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h3 className="text-lg font-bold">{renting ? "You are renting" : "You are the operator"}</h3>
        <span className="pill">{rental.state}</span>
      </div>
      <Facts
        facts={[
          ["Locked payment", usdg(fromUnits(rental.usdgAmount))],
          ["Operator's deposit", usdg(fromUnits(rental.operatorBond))],
          [renting ? "Operator" : "Renter", shortAddress(renting ? rental.operator : rental.renter)],
        ]}
      />
      {rental.state === "Reserved" && <p className="text-muted">{rental.holdExpiry > now ? `Held for ${duration(rental.holdExpiry - now)}.` : "The hold has run out."} The full payment can be returned until the GPU starts.</p>}
      <div className="grid gap-2 empty:hidden sm:flex">
        {(rental.state === "Reserved" || forgotten) && <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => act({ kind: "refund", id: rental.id }, "The payment was returned.")}>Return the payment</button>}
        {rental.state === "Active" && renting && <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => act({ kind: "release", id: rental.id, amount: rental.usdgAmount }, "The operator was paid in full.")}>Finish and pay in full</button>}
      </div>
      {busy && <p role="status" className="flex items-center gap-2 text-muted"><BusyLabel busy working="Check your wallet">{null}</BusyLabel></p>}
      <ActionNotice status={status} />
    </article>
  );
}

function EscrowSection({ account }: { account: Address }) {
  const read = useCallback(() => readEscrow(account), [account]);
  const { data, failed, refresh } = useLive(read, account, 60_000);
  const { status, busy, run } = useAction();
  return (
    <section aria-labelledby="escrow-heading">
      <h2 id="escrow-heading" className="mb-4 text-2xl font-bold">Escrow rentals</h2>
      <div className="grid gap-4">
        {!data && (failed ? <Notice tone="warn">Your escrow rentals are not available right now. This page keeps trying.</Notice> : <PageLoading />)}
        {data && data.available > 0n && (
          <div className="panel grid gap-3 p-4 sm:p-6">
            <p><strong>{usdg(fromUnits(data.available))}</strong> is yours to withdraw from the escrow contract.</p>
            <button
              type="button"
              className="btn btn-primary sm:justify-self-start"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await leaveEscrow(account, { kind: "withdraw", amount: data.available });
                  await refresh();
                  return "The USDG is in your wallet.";
                })
              }
            >
              <BusyLabel busy={busy} working="Check your wallet">Withdraw</BusyLabel>
            </button>
          </div>
        )}
        <ActionNotice status={status} />
        {data?.rentals.map((rental) => <EscrowCard key={rental.id} rental={rental} account={account} refresh={refresh} />)}
        {data && data.rentals.length === 0 && <div className="panel"><EmptyState title="No escrow rentals">Texel and LATENS take payment directly, so their rentals are listed above. Rentals with operators that use the {robinhoodChain.name} escrow contract appear here.</EmptyState></div>}
      </div>
    </section>
  );
}

function Wallet({ account }: { account: Address }) {
  const usdgBalance = useUsdg(account).data;
  const vault = useVault(account).data;
  const value = vault && CREDIT_SYMBOLS.reduce((sum, symbol) => sum + fromUnits(vault.credits[symbol].balance) * backingOf(vault.credits[symbol]), 0);
  return (
    <aside className="panel-lift p-5 sm:p-6 lg:sticky lg:top-24">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-bold">Your wallet</h2>
        <LiveTag />
      </div>
      <dl className="mt-3 divide-y divide-line">
        <Row label="USDG">{usdgBalance === null ? "–" : credits(fromUnits(usdgBalance))}</Row>
        {VAULT_ADDRESS && CREDIT_SYMBOLS.map((symbol) => <Row key={symbol} label={`${symbol} (${CREDITS[symbol].gpu})`}>{vault ? credits(fromUnits(vault.credits[symbol].balance)) : "–"}</Row>)}
        {VAULT_ADDRESS && <Row label="Credits at backing" strong>{value === null ? "–" : usd(value)}</Row>}
      </dl>
      {VAULT_ADDRESS && <Link href="/trade" className="btn btn-quiet mt-4 w-full">Trade credits</Link>}
    </aside>
  );
}

export function PortfolioView() {
  const { address, openWallet } = useAuth();
  const rentals = useRentals().filter(({ wallet }) => wallet === address);
  const title = <PageTitle title="My GPUs">Your balances and rentals in one place.</PageTitle>;
  if (!address) {
    return (
      <>
        {title}
        <div className="panel">
          <EmptyState title="Connect your wallet to see your GPUs">
            <p>You can look at every price without one.</p>
            <div className="mt-5 grid gap-2 sm:flex sm:justify-center">
              <button type="button" className="btn btn-primary" onClick={openWallet}>Connect Wallet</button>
              <Link href="/gpu" className="btn btn-quiet">See GPU prices</Link>
            </div>
          </EmptyState>
        </div>
      </>
    );
  }
  return (
    <>
      {title}
      <div className="grid items-start gap-8 lg:grid-cols-[1fr_20rem]">
        <div className="grid min-w-0 gap-10">
          <section aria-labelledby="rentals-heading">
            <h2 id="rentals-heading" className="mb-4 text-2xl font-bold">Texel and LATENS rentals</h2>
            <div className="grid gap-4">
              {rentals.map((rental) => <RentalCard key={rental.key} rental={rental} />)}
              {rentals.length === 0 && (
                <div className="panel">
                  <EmptyState title="No rentals yet">
                    <p>When you rent a GPU, its connection details and time left appear here.</p>
                    <Link href="/gpu" className="btn btn-primary mt-5">Rent a GPU</Link>
                  </EmptyState>
                </div>
              )}
            </div>
            <p className="mt-3 text-sm text-muted">This list is kept only in this browser. Clearing its data, or using another device, hides these rentals here but does not end them.</p>
          </section>
          {ESCROW_ADDRESS && <EscrowSection key={address} account={address} />}
        </div>
        <Wallet account={address} />
      </div>
    </>
  );
}

"use client";

import Link from "next/link";
import { useState } from "react";
import { AUTO_REFUND_MS, CREDITS, EXPIRY_ALERT_MINUTES, OPERATORS, SAMPLE_ACCESS } from "@/data/mockData";
import { cancelReservation, endEarly, portfolioValue, requestFailureRefund, settle, simulateFault, startReservation } from "@/lib/engine";
import { credits, duration, hoursLabel, timeAgo, usd, usdg } from "@/lib/format";
import { backing } from "@/lib/math";
import { perform, useAction, useAppState, useNow } from "@/lib/store";
import { CREDIT_SYMBOLS, type AppState, type Rental } from "@/lib/types";
import { useAuth } from "../auth";
import { RentalStatusBadge } from "../rental";
import { ActionNotice, BusyLabel, EmptyState, Modal, Notice, PageLoading, PageTitle, Row, SampleTag } from "../ui";

type RunAction = (name: string, change: (state: AppState, now: number) => AppState, message: (rental: Rental) => string) => void;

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
      <p className="mb-1 text-sm text-muted">{label} (sample, does not connect)</p>
      <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
        <code className="flex min-h-11 items-center rounded-2xl bg-sunken px-3 py-2 font-mono text-sm break-all select-all">{value}</code>
        <button type="button" className="btn btn-quiet" onClick={() => void copy()}>{result === "Copied" ? "Copied" : "Copy"}</button>
      </div>
      <p role="status" className={result && result !== "Copied" ? "mt-1 text-sm text-muted" : "sr-only"}>{result}</p>
    </div>
  );
}

function RentalCard({ rental }: { rental: Rental }) {
  const now = useNow();
  const { status, busy, run } = useAction();
  const [action, setAction] = useState("");
  const [confirming, setConfirming] = useState<"end" | "cancel" | null>(null);
  const operator = OPERATORS.find(({ id }) => id === rental.operatorId);
  const remaining = rental.endsAt === null ? 0 : rental.endsAt - now;
  const total = rental.rentalPrice + rental.reservationFee;
  const reserved = rental.status === "paid" && rental.reservedUntil !== null;
  const broken = rental.status === "running" && rental.failedAt !== null;

  const act: RunAction = (name, change, message) => {
    setAction(name);
    setConfirming(null);
    void run(async () => {
      const result = await perform((state, at) => {
        const next = change(state, at);
        return { state: next, result: next.rentals.find(({ id }) => id === rental.id) ?? rental };
      });
      return message(result);
    });
  };
  const label = (name: string, text: string, working: string) => <BusyLabel busy={busy && action === name} working={working}>{text}</BusyLabel>;
  const returned = (item: Rental) => `${usdg(item.settlement?.buyer ?? 0)} was returned to your balance.`;

  return (
    <article className="panel grid gap-4 p-4 sm:p-6" aria-label={`Rental ${rental.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-xl font-bold">{CREDITS[rental.credit].gpu} for {hoursLabel(rental.hours)}</h3>
          <p className="text-muted">{operator?.name}, {operator?.region}. Order {rental.id}</p>
        </div>
        <RentalStatusBadge status={rental.status} />
      </div>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <div>
          <dt className="text-sm text-muted">{reserved ? "Held for" : "Time left"}</dt>
          <dd className="text-xl font-bold">{reserved ? duration((rental.reservedUntil ?? now) - now) : rental.status === "running" ? duration(remaining) : "Not started"}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted">Cost</dt>
          <dd className="text-xl font-bold">{usdg(total)}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted">Operator deposit</dt>
          <dd className="text-xl font-bold">{usdg(rental.deposit)}</dd>
        </div>
      </dl>

      {broken && <Notice tone="bad">This GPU has stopped responding. {usdg(settle(rental, "failed-while-running", now).buyer)} will be refunded from escrow automatically within {Math.max(1, Math.ceil(((rental.failedAt ?? now) + AUTO_REFUND_MS - now) / 1_000))} seconds, or you can claim it now.</Notice>}
      {rental.status === "running" && !broken && (
        rental.access === "ssh" ? (
          <CopyField label="SSH command" value={`ssh ${SAMPLE_ACCESS.sshUser}@${SAMPLE_ACCESS.sshHost} -p ${SAMPLE_ACCESS.sshPort}`} />
        ) : (
          <CopyField label="Jupyter link" value={SAMPLE_ACCESS.jupyterUrl} />
        )
      )}
      {rental.status === "starting" && <Notice tone="warn">Checking the GPU before we hand it over.</Notice>}
      {rental.status === "paid" && !reserved && <Notice tone="warn">Payment is in escrow. The operator is getting the GPU ready.</Notice>}

      {reserved && (
        <div className="grid gap-2 sm:flex">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => act("start", (state, at) => startReservation(state, rental.id, at), () => "Your GPU is being prepared.")}>
            {label("start", "Start GPU", "Starting")}
          </button>
          <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => setConfirming("cancel")}>{label("cancel", "Cancel reservation", "Cancelling")}</button>
        </div>
      )}
      {rental.status === "running" && (
        <div className="grid gap-2 sm:flex sm:flex-wrap">
          <button type="button" className={`btn ${broken ? "btn-primary" : "btn-quiet"}`} disabled={busy} onClick={() => act("refund", (state, at) => requestFailureRefund(state, rental.id, at), returned)}>
            {label("refund", broken ? "Claim refund" : "Report a problem", "Checking the GPU")}
          </button>
          {!broken && (
            <>
              <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => setConfirming("end")}>{label("end", "End early", "Ending")}</button>
              <button type="button" className="btn btn-quiet !border-control border-dashed" disabled={busy} onClick={() => act("break", (state, at) => simulateFault(state, rental.id, at), () => "The GPU is now broken, so you can try the refund.")}>
                {label("break", "Break this GPU (demo)", "Breaking")}
              </button>
            </>
          )}
        </div>
      )}
      <ActionNotice status={status} />

      <Modal open={confirming === "end"} title="End this rental early?" onClose={() => setConfirming(null)}>
        <p>You get back about <strong>{usdg(settle(rental, "ended-early", now).buyer)}</strong> for unused time. The operator keeps the reservation fee and gets their deposit back.</p>
        <p className="mt-2 text-muted">Save your work first. You will lose access to this GPU.</p>
        <div className="mt-5 grid gap-2">
          <button type="button" className="btn btn-primary" onClick={() => act("end", (state, at) => endEarly(state, rental.id, at), returned)}>End rental</button>
          <button type="button" className="btn btn-quiet" onClick={() => setConfirming(null)}>Keep it running</button>
        </div>
      </Modal>
      <Modal open={confirming === "cancel"} title="Cancel this reservation?" onClose={() => setConfirming(null)}>
        <p>You get back the rental price of <strong>{usdg(rental.rentalPrice)}</strong>. The operator keeps the {usdg(rental.reservationFee)} reservation fee and gets their deposit back.</p>
        <div className="mt-5 grid gap-2">
          <button type="button" className="btn btn-primary" onClick={() => act("cancel", (state, at) => cancelReservation(state, rental.id, at), returned)}>Cancel reservation</button>
          <button type="button" className="btn btn-quiet" onClick={() => setConfirming(null)}>Keep it</button>
        </div>
      </Modal>
    </article>
  );
}

const CLOSED_REASON: Record<NonNullable<Rental["settlement"]>["reason"], string> = {
  completed: "Finished on time",
  "ended-early": "You ended it early",
  "failed-health-check": "Did not pass its health check",
  "failed-while-running": "The GPU stopped working",
  "reservation-cancelled": "You cancelled the reservation",
  "reservation-expired": "The reservation ran out",
};

export function PortfolioView() {
  const state = useAppState();
  const now = useNow();
  const { session, openSignIn } = useAuth();
  const title = <PageTitle title="My GPUs">Your balances, running GPUs and refunds in one place.</PageTitle>;

  if (!state) return <>{title}<PageLoading /></>;
  if (!session) {
    return (
      <>
        {title}
        <div className="panel">
          <EmptyState title="Sign in to see your GPUs">
            <p>You can look at every price without an account.</p>
            <div className="mt-5 grid gap-2 sm:flex sm:justify-center">
              <button type="button" className="btn btn-primary" onClick={openSignIn}>Sign in to continue</button>
              <Link href="/gpu" className="btn btn-quiet">See GPU prices</Link>
            </div>
          </EmptyState>
        </div>
      </>
    );
  }

  const active = state.rentals.filter(({ status }) => status !== "ended" && status !== "refunded");
  const past = state.rentals.filter(({ status }) => status === "ended" || status === "refunded");
  const endingSoon = active.filter(({ status, endsAt }) => status === "running" && endsAt !== null && endsAt - now <= EXPIRY_ALERT_MINUTES * 60_000);

  return (
    <>
      {title}
      {endingSoon.length > 0 && (
        <div className="mb-6 grid gap-2">
          {endingSoon.map((rental) => (
            <Notice key={rental.id} tone="warn">Your {CREDITS[rental.credit].gpu} rental ends in {duration((rental.endsAt ?? now) - now)}. Save your work now.</Notice>
          ))}
        </div>
      )}
      <div className="grid items-start gap-8 lg:grid-cols-[1fr_20rem]">
        <div className="grid min-w-0 gap-10">
          <section aria-labelledby="active-heading">
            <h2 id="active-heading" className="mb-4 text-2xl font-bold">Active rentals</h2>
            <div className="grid gap-4">
              {active.map((rental) => <RentalCard key={rental.id} rental={rental} />)}
              {active.length === 0 && (
                <div className="panel">
                  <EmptyState title="No active rentals">
                    <p>When you launch a GPU, its connection details and time left appear here.</p>
                    <Link href="/gpu" className="btn btn-primary mt-5">Redeem for GPU</Link>
                  </EmptyState>
                </div>
              )}
            </div>
          </section>
          <section aria-labelledby="past-heading">
            <h2 id="past-heading" className="mb-4 text-2xl font-bold">Past rentals</h2>
            {past.length === 0 ? (
              <div className="panel"><EmptyState title="Nothing here yet">Finished and refunded rentals appear here.</EmptyState></div>
            ) : (
              <ul className="panel divide-y divide-line">
                {past.map((rental) => (
                  <li key={rental.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <p className="font-bold">{CREDITS[rental.credit].gpu} for {hoursLabel(rental.hours)}</p>
                      <p className="text-sm text-muted">{rental.settlement && CLOSED_REASON[rental.settlement.reason]}. Ordered {timeAgo(rental.createdAt, now).toLowerCase()}</p>
                      {rental.settlement && rental.settlement.buyer > 0 && <p className="mt-1 text-sm font-semibold">Returned to you: {usdg(rental.settlement.buyer)}</p>}
                    </div>
                    <RentalStatusBadge status={rental.status} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
        <section className="panel-lift p-5 max-lg:order-first sm:p-6" aria-labelledby="balance-heading">
          <div className="flex items-center justify-between gap-2">
            <h2 id="balance-heading" className="text-xl font-bold">Total value</h2>
            <SampleTag />
          </div>
          <p className="mt-2 text-4xl font-bold">{usd(portfolioValue(state))}</p>
          <p className="mt-1 text-sm text-muted">Credits are valued at their backing, before fees.</p>
          <dl className="mt-4 divide-y divide-line border-t border-line">
            <Row label="USDG">{usdg(state.balances.usdg)}</Row>
            {CREDIT_SYMBOLS.map((symbol) => (
              <Row key={symbol} label={`${symbol} (${CREDITS[symbol].gpu})`}>
                {credits(state.balances.credits[symbol])}
                <span className="block text-sm font-medium text-muted">{usd(state.balances.credits[symbol] * backing(state.vaults[symbol]))}</span>
              </Row>
            ))}
          </dl>
          <div className="mt-4 grid gap-2">
            <Link href="/gpu" className="btn btn-primary">Redeem for GPU</Link>
            <Link href="/trade" className="btn btn-quiet">Trade credits</Link>
          </div>
        </section>
      </div>
    </>
  );
}

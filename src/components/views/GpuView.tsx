"use client";

import Link from "next/link";
import { useState } from "react";
import { CREDITS, MAX_RENTAL_HOURS, OPERATORS, RESERVATION_FEE_RATE, RESERVATION_MINUTES, SAMPLE_SSH_KEY } from "@/data/mockData";
import { hoursForCredits, launch, priceRental, sshKeyProblem } from "@/lib/engine";
import { credits, hoursLabel, percent, usd, usdg } from "@/lib/format";
import { DEPOSIT_RATE, backing, quoteRedeem } from "@/lib/math";
import { perform, setFailNextHealthCheck, useAction, useAppState, useFailNextHealthCheck } from "@/lib/store";
import type { AccessMethod, CreditSymbol, PaymentMethod } from "@/lib/types";
import { useAuth } from "../auth";
import { RentalStatusBadge, RentalSteps } from "../rental";
import { ActionNotice, BusyLabel, Choices, CreditChoices, Notice, PageLoading, PageTitle, Row, SampleTag } from "../ui";

const SORTS = [
  { value: "price", label: "Lowest price" },
  { value: "uptime", label: "Best uptime" },
  { value: "start", label: "Fastest start" },
] as const;
const HOUR_PRESETS = [1, 4, 8, 24];
const ACCESS = [
  { value: "jupyter", label: "Jupyter notebook" },
  { value: "ssh", label: "SSH key" },
] as const;
const START = [
  { value: "now", label: "Start now" },
  { value: "later", label: `Hold for ${RESERVATION_MINUTES} min` },
] as const;

const PAYMENTS = [
  { value: "credits", label: "Redeem credits" },
  { value: "usdg", label: "Pay with USDG" },
] as const;

export function GpuView({ initialCredit }: { initialCredit: CreditSymbol }) {
  const state = useAppState();
  const { session, openSignIn } = useAuth();
  const { status, busy, run, clear } = useAction();
  const failHealthCheck = useFailNextHealthCheck();
  const [credit, setCredit] = useState<CreditSymbol>(initialCredit);
  const [hoursText, setHoursText] = useState("4");
  const [sort, setSort] = useState<(typeof SORTS)[number]["value"]>("price");
  const [chosenOperator, setChosenOperator] = useState<string | null>(null);
  const [access, setAccess] = useState<AccessMethod>("jupyter");
  const [sshKey, setSshKey] = useState("");
  const [keyTouched, setKeyTouched] = useState(false);
  const [start, setStart] = useState<"now" | "later">("now");
  const [payWith, setPayWith] = useState<PaymentMethod>("credits");
  const [launchedId, setLaunchedId] = useState<string | null>(null);

  const title = <PageTitle title="Redeem for GPU">Turn your credits into a running GPU in one step, or pay with USDG instead. You see the full price before you sign in.</PageTitle>;
  if (!state) return <>{title}<PageLoading /></>;

  const hours = /^\d{1,3}$/.test(hoursText) ? Number(hoursText) : 0;
  const hoursValid = hours >= 1 && hours <= MAX_RENTAL_HOURS;
  const offers = OPERATORS.flatMap((operator) => {
    const price = priceRental(state.vaults[credit], operator, credit, hoursValid ? hours : 1);
    return price ? [{ operator, price }] : [];
  }).sort((a, b) =>
    sort === "price" ? a.price.pricePerHour - b.price.pricePerHour : sort === "uptime" ? b.operator.uptimePct - a.operator.uptimePct : a.operator.startMinutes - b.operator.startMinutes,
  );
  const offer = offers.find(({ operator }) => operator.id === chosenOperator) ?? offers[0];
  const keyProblem = access === "ssh" ? sshKeyProblem(sshKey) : null;
  const launched = state.rentals.find((rental) => rental.id === launchedId);
  const inProgress = launched?.status === "paid" && launched.startsAt !== null ? true : launched?.status === "starting";

  const change = (apply: () => void) => {
    clear();
    setLaunchedId(null);
    apply();
  };

  const price = offer?.price;
  const balance = payWith === "usdg" ? state.balances.usdg : state.balances.credits[credit];
  const payment = price ? (payWith === "usdg" ? price.total : price.creditsNeeded) : 0;
  const redeeming = payWith === "credits";
  const redeemed = price && quoteRedeem(state.vaults[credit], price.creditsNeeded);
  const affordableHours = offer ? hoursForCredits(state.vaults[credit], offer.operator, credit, state.balances.credits[credit]) : 0;
  const tooExpensive = Boolean(session) && payment > balance;

  const submit = () => {
    if (!session) return openSignIn();
    if (!offer || !hoursValid) return;
    if (keyProblem) return setKeyTouched(true);
    setLaunchedId(null);
    void run(async () => {
      const rental = await perform((current, now) => {
        const done = launch(current, { credit, operatorId: offer.operator.id, hours, access, sshKey, payWith, start, healthy: !failHealthCheck, maxPayment: payment }, now);
        return { state: done.state, result: done.rental };
      });
      setFailNextHealthCheck(false);
      setLaunchedId(rental.id);
      return start === "later" ? `Payment received. Your GPU is held for ${RESERVATION_MINUTES} minutes.` : "Payment received. Your GPU is being prepared.";
    });
  };

  return (
    <>
      {title}
      <form
        className="grid items-start gap-6 lg:grid-cols-[1fr_21rem]"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <div className="panel grid min-w-0 gap-8 p-4 sm:p-6">
          <div>
            <Choices legend="How do you want to pay?" options={PAYMENTS} value={payWith} onChange={(value) => change(() => setPayWith(value))} />
            <p className="mt-2 text-muted">
              {redeeming ? "Your credits are swapped for USDG at the Vault, and that USDG pays the operator. You press one button." : "USDG from your balance pays the operator. Your credits stay as they are."}
            </p>
          </div>

          <div>
            <CreditChoices legend={redeeming ? "Credit to redeem" : "GPU"} value={credit} onChange={(value) => change(() => setCredit(value))} />
            <p className="mt-2 text-muted">{CREDITS[credit].gpu} with {CREDITS[credit].memory} of memory. {CREDITS[credit].goodFor}.</p>
          </div>

          <div>
            <label htmlFor="hours" className="mb-2 block font-semibold">Hours</label>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-[8rem_repeat(4,1fr)]">
              <input id="hours" className="input col-span-4 text-lg font-bold sm:col-span-1" inputMode="numeric" autoComplete="off" value={hoursText} aria-invalid={!hoursValid} aria-describedby="hours-problem" onChange={(event) => change(() => setHoursText(event.target.value.trim()))} />
              {HOUR_PRESETS.map((preset) => (
                <button key={preset} type="button" aria-pressed={hours === preset} className="btn btn-quiet !px-1 aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-page" onClick={() => change(() => setHoursText(String(preset)))}>
                  {preset} h
                </button>
              ))}
            </div>
            <p id="hours-problem" className="mt-2 font-medium text-bad empty:hidden">{hoursValid ? null : `Enter a whole number from 1 to ${MAX_RENTAL_HOURS}.`}</p>
            {redeeming && (
              <button type="button" className="btn btn-quiet mt-2 w-full sm:w-auto" disabled={Boolean(session) && affordableHours === 0} onClick={() => (session ? change(() => setHoursText(String(affordableHours))) : openSignIn())}>
                {session && affordableHours > 0 ? `Use my ${credit}: up to ${hoursLabel(affordableHours)}` : `Use all my ${credit}`}
              </button>
            )}
          </div>

          <fieldset className="min-w-0">
            <legend className="mb-2 flex w-full flex-wrap items-center gap-3 font-semibold">Operator <SampleTag /></legend>
            <label className="mb-3 flex flex-wrap items-center gap-3 text-muted">
              Sort by
              <select className="input !w-auto font-semibold" value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}>
                {SORTS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <div className="grid gap-2">
              {offers.map(({ operator, price: offerPrice }) => (
                <label key={operator.id} className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-md border border-control p-4 hover:bg-sunken has-checked:border-ink has-checked:bg-sunken has-checked:ring-1 has-checked:ring-ink has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-coral sm:grid-cols-[1.6fr_1fr_1fr_1fr]">
                  <span className="col-span-2 flex items-center gap-3 sm:col-span-1">
                    <input type="radio" name="operator" className="size-5 shrink-0 accent-coral" checked={offer?.operator.id === operator.id} onChange={() => change(() => setChosenOperator(operator.id))} />
                    <span>
                      <span className="block font-bold">{operator.name}</span>
                      <span className="block text-sm text-muted">{operator.region}</span>
                    </span>
                  </span>
                  <span><span className="block text-sm text-muted">Per hour</span><span className="font-bold">{usd(offerPrice.pricePerHour)}</span></span>
                  <span><span className="block text-sm text-muted">Uptime</span><span className="font-bold">{percent(operator.uptimePct, 2)}</span></span>
                  <span><span className="block text-sm text-muted">Starts in</span><span className="font-bold">{operator.startMinutes} min</span></span>
                </label>
              ))}
            </div>
          </fieldset>

          <div>
            <Choices legend="How will you connect?" options={ACCESS} value={access} onChange={(value) => change(() => setAccess(value))} />
            {access === "jupyter" ? (
              <p className="mt-2 text-muted">Jupyter opens in your browser. There is nothing to install.</p>
            ) : (
              <div className="mt-4">
                <label htmlFor="ssh-key" className="font-semibold">SSH public key</label>
                <p id="ssh-help" className="mt-1 mb-2 text-sm text-muted">SSH lets you control the GPU from a terminal. Paste the key from your file that ends in .pub. Never paste a private key.</p>
                <textarea id="ssh-key" className="input min-h-24 py-2 font-mono text-sm" spellCheck={false} autoComplete="off" placeholder="ssh-ed25519 AAAA…" value={sshKey} aria-invalid={keyTouched && Boolean(keyProblem)} aria-describedby="ssh-help ssh-problem" onBlur={() => setKeyTouched(sshKey !== "")} onChange={(event) => change(() => setSshKey(event.target.value))} />
                <p id="ssh-problem" className="mt-1 font-medium text-bad empty:hidden">{keyTouched ? keyProblem : null}</p>
                <button type="button" className="btn btn-quiet mt-2" onClick={() => change(() => setSshKey(SAMPLE_SSH_KEY))}>Use a sample key</button>
              </div>
            )}
          </div>

          <div>
            <Choices legend="When do you need it?" options={START} value={start} onChange={(value) => change(() => setStart(value))} />
            {start === "later" && <p className="mt-2 text-muted">You pay now and start it from My GPUs. If you do not start in time, you get the rental price back and the operator keeps the reservation fee.</p>}
          </div>
        </div>

        <aside className="panel grid gap-4 p-4 sm:p-6 lg:sticky lg:top-20">
          <h2 className="text-2xl font-bold">{redeeming ? "Your redemption" : "Your total"}</h2>
          {offer && price && hoursValid ? (
            <>
              <dl className="divide-y divide-line">
                <Row label={`${CREDITS[credit].gpu} for ${hoursLabel(hours)}`}>{usdg(price.rentalPrice)}</Row>
                <Row label={`Reservation fee (${percent(RESERVATION_FEE_RATE * 100)})`}>{usdg(price.reservationFee)}</Row>
                <Row label="Total" strong>{usdg(price.total)}</Row>
              </dl>
              <div className="rounded-md bg-sunken p-4">
                <p className="text-sm text-muted">{redeeming ? "You redeem" : "You pay"}</p>
                <p className="text-2xl font-extrabold break-words">{payWith === "usdg" ? usdg(payment) : `${credits(payment)} ${credit}`}</p>
                {redeeming && redeemed && (
                  <p className="mt-1 text-sm text-muted">
                    At {usd(backing(state.vaults[credit]), 4)} backing each, including the Vault&apos;s 0.25% fee of {usdg(redeemed.fee)}.
                  </p>
                )}
                {session && <p className="mt-1 text-sm text-muted">You have {payWith === "usdg" ? usdg(balance) : `${credits(balance)} ${credit}`}.</p>}
              </div>
              {tooExpensive && (
                <Notice tone="warn">
                  You do not have enough {redeeming ? credit : "USDG"}. Choose fewer hours, pay another way{redeeming ? <>, or <Link href={`/trade?credit=${credit}`} className="underline">buy {credit}</Link></> : null}.
                </Notice>
              )}
            </>
          ) : (
            <p className="text-muted">Enter the hours you need to see the price.</p>
          )}
          <button type="submit" className="btn btn-primary w-full text-lg" disabled={busy || inProgress || !hoursValid || tooExpensive}>
            <BusyLabel busy={busy} working="Paying">Launch GPU</BusyLabel>
          </button>
          {!session && <p className="text-sm text-muted">You will be asked to sign in first. Nothing is charged until you press Launch GPU again.</p>}
          {status.kind === "error" && <ActionNotice status={status} />}
          {launched && (
            <section className="grid gap-3 border-t border-line pt-4" aria-label="Your new rental">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold">{CREDITS[launched.credit].gpu} for {hoursLabel(launched.hours)}</h3>
                <RentalStatusBadge status={launched.status} />
              </div>
              <RentalSteps rental={launched} />
              <Link href="/portfolio" className="btn btn-quiet">Open My GPUs</Link>
            </section>
          )}
          <p className="border-t border-line pt-4 text-sm leading-relaxed text-muted">
            The operator puts {offer && hoursValid ? usdg(offer.price.deposit) : "a deposit"} ({percent(DEPOSIT_RATE * 100)} of the rental price) in escrow, a locked holding account. If the GPU fails, you get that deposit, your reservation fee and all unused time.
          </p>
        </aside>
      </form>
    </>
  );
}

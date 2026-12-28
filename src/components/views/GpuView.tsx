"use client";

import Link from "next/link";
import { useState } from "react";
import { PROVIDERS, VAULT_ADDRESS, type ProviderId } from "@/config/network";
import { CREDITS, type CreditSymbol } from "@/data/credits";
import { credits, duration, fromUnits, minutesLabel, usd, usdg } from "@/lib/format";
import { getQuote, payAndLaunch, type LaunchQuote } from "@/lib/launch";
import { sshKeyProblem } from "@/lib/ssh";
import { useAction, useNow } from "@/lib/store";
import { creditsFor } from "@/lib/vault";
import { useAuth } from "../auth";
import { OfferNotes } from "../OfferNotes";
import { ActionNotice, BusyLabel, Choices, CreditChoices, EmptyState, LiveTag, Notice, PageLoading, PageTitle, ProviderBadge, Row } from "../ui";
import { useOffers, useUsdg, useVault } from "../useVault";

const PROVIDER_FILTERS = [
  { value: "all", label: "Both" },
  { value: "texel", label: "Texel" },
  { value: "latens", label: "LATENS" },
] as const;
const LENGTHS: Record<ProviderId, { presets: readonly number[]; unit: string; perUnit: number; most: number; least: number }> = {
  texel: { presets: [10, 30, 60, 240], unit: "Minutes", perUnit: 1, least: 10, most: 1_440 },
  latens: { presets: [60, 240, 480, 1_440], unit: "Hours", perUnit: 60, least: 60, most: 10_080 },
};
const PAYMENTS = [
  { value: "usdg", label: "Use USDG" },
  { value: "credits", label: "Use credits" },
] as const;

export function GpuView({ initialCredit, initialOffer }: { initialCredit: CreditSymbol; initialOffer: string | null }) {
  const { address, openWallet } = useAuth();
  const { data, failed, refresh } = useOffers();
  const usdgBalance = useUsdg(address);
  const vault = useVault(address);
  const now = useNow();
  const { status, busy, run, clear } = useAction();
  const [credit, setCredit] = useState<CreditSymbol>(initialCredit);
  const [provider, setProvider] = useState<ProviderId | "all">("all");
  const [chosen, setChosen] = useState<string | null>(initialOffer);
  const [minutesText, setMinutesText] = useState<string | null>(null);
  const [sshKey, setSshKey] = useState("");
  const [keyTouched, setKeyTouched] = useState(false);
  const [payWith, setPayWith] = useState<"usdg" | "credits">("usdg");
  const [quote, setQuote] = useState<LaunchQuote | null>(null);
  const [step, setStep] = useState("");
  const [launched, setLaunched] = useState(false);

  const inTier = data?.offers.filter((offer) => offer.sku === credit && (provider === "all" || offer.provider === provider)) ?? [];
  const offers = inTier.filter(({ available }) => available);
  const listedOnly = inTier.filter(({ available, inStock }) => inStock && !available).length;
  const listed = offers.find(({ id }) => id === chosen) ?? offers[0];
  const held = quote && address === quote.wallet && quote.expiresAt > now ? quote : null;
  // A held price stays with its own GPU, even if that GPU leaves the list while the person is deciding.
  const offer = held?.offer ?? listed;
  const length = LENGTHS[offer?.provider ?? "texel"];
  const text = minutesText ?? "1";
  const minutes = minutesText === null ? 60 : /^\d{1,5}$/.test(text) ? Number(text) * length.perUnit : 0;
  const minutesProblem = minutes >= length.least && minutes <= length.most ? null : `Enter a whole number from ${length.least / length.perUnit} to ${(length.most / length.perUnit).toLocaleString("en-US")}.`;
  const keyProblem = sshKeyProblem(sshKey);
  const market = vault.data?.credits[credit];
  const needed = held && market && vault.data ? creditsFor(market, held.amount, vault.data.feeBps) : null;
  const short = !held ? false : payWith === "usdg" ? usdgBalance.data !== null && usdgBalance.data < held.amount : needed !== null && market !== undefined && market.balance < needed;

  const change = (apply: () => void) => {
    if (busy) return;
    clear();
    setQuote(null);
    setLaunched(false);
    apply();
  };
  const selectOffer = (id: string, next: ProviderId) => change(() => {
    setChosen(id);
    if (next !== offer?.provider) setMinutesText(null);
  });

  const submit = () => {
    if (!address) return openWallet();
    if (!offer || minutesProblem || busy) return;
    if (keyProblem) return setKeyTouched(true);
    setLaunched(false);
    if (!held) {
      setStep("Asking for the exact price");
      return void run(async () => {
        setQuote(await getQuote(offer, minutes, sshKey, address));
        return "This is the exact price. Nothing is paid until you approve it in your wallet.";
      });
    }
    setStep("Check your wallet");
    void run(async () => {
      try {
        await payAndLaunch(held, { withCredits: payWith === "credits", onRedeemed: () => setPayWith("usdg"), onStep: setStep });
        setQuote(null);
        setLaunched(true);
        return "Paid. Your GPU is starting, and its connection details are in My GPUs.";
      } finally {
        void refresh();
        void usdgBalance.refresh();
        void vault.refresh();
      }
    });
  };

  return (
    <>
      <PageTitle title="Rent a GPU">Live GPUs from Texel and LATENS. You see the exact price before you pay, and the payment comes from your own wallet.</PageTitle>
      <form
        className="grid items-start gap-6 lg:grid-cols-[1fr_21rem]"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <div className="panel grid min-w-0 gap-8 p-4 sm:p-8">
          <div>
            <CreditChoices legend="GPU" value={credit} onChange={(value) => change(() => (setCredit(value), setChosen(null), setMinutesText(null)))} />
            <p className="mt-2 text-muted">{CREDITS[credit].goodFor}.</p>
          </div>

          <fieldset className="min-w-0">
            <legend className="mb-2 flex w-full flex-wrap items-center gap-3 font-semibold">Available now {data && <LiveTag />}</legend>
            <Choices legend="Provider" hideLegend options={PROVIDER_FILTERS} value={provider} onChange={(value) => change(() => (setProvider(value), setChosen(null), setMinutesText(null)))} className="mb-3 grid grid-cols-3 gap-2" />
            <div className="grid gap-2">
              <OfferNotes data={data} failed={failed} />
              {!data && !failed && <PageLoading />}
              {data && offers.length === 0 && <EmptyState title={`No ${CREDITS[credit].gpu} is free right now`}>Try another GPU. This list updates every 30 seconds.</EmptyState>}
              {offers.map((item) => (
                <label key={`${item.provider}:${item.id}`} className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl border border-line p-4 transition-colors hover:border-control hover:bg-raised has-checked:border-accent has-checked:bg-raised has-checked:ring-1 has-checked:ring-accent has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent sm:grid-cols-[1.8fr_1fr_1fr]">
                  <span className="col-span-2 flex items-center gap-3 sm:col-span-1">
                    <input type="radio" name="offer" className="size-5 shrink-0 accent-brand" checked={offer?.id === item.id} onChange={() => selectOffer(item.id, item.provider)} />
                    <span className="min-w-0">
                      <span className="mr-2 font-bold">{item.gpuModel}</span>
                      <ProviderBadge provider={item.provider} />
                      {item.region && <span className="block text-sm text-muted">{item.region}</span>}
                    </span>
                  </span>
                  <span><span className="block text-sm text-muted">Per hour</span><span className="font-bold">{usd(item.pricePerHourUsd)}</span></span>
                  <span><span className="block text-sm text-muted">Memory</span><span className="font-bold">{item.vramGb ? `${item.vramGb} GB` : "Not listed"}</span></span>
                </label>
              ))}
            </div>
            {listedOnly > 0 && <p className="mt-3 text-sm text-muted">LATENS lists {listedOnly} more {CREDITS[credit].gpu} {listedOnly === 1 ? "offer" : "offers"} that cannot be paid for from a wallet, so {listedOnly === 1 ? "it is" : "they are"} not shown.</p>}
          </fieldset>

          <div>
            <label htmlFor="length" className="mb-2 block font-semibold">{length.unit}</label>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-[8rem_repeat(4,1fr)]">
              <input id="length" className="input col-span-4 text-lg font-bold sm:col-span-1" inputMode="numeric" autoComplete="off" value={minutesText ?? String(60 / length.perUnit)} aria-invalid={Boolean(minutesProblem)} aria-describedby="length-problem" onChange={(event) => change(() => setMinutesText(event.target.value.trim()))} />
              {length.presets.map((preset) => (
                <button key={preset} type="button" aria-pressed={minutes === preset} className="btn btn-quiet !px-1" onClick={() => change(() => setMinutesText(String(preset / length.perUnit)))}>
                  {preset < 60 ? `${preset} min` : `${preset / 60} h`}
                </button>
              ))}
            </div>
            <p id="length-problem" className="mt-2 font-medium text-bad empty:hidden">{minutesProblem}</p>
          </div>

          <div>
            <label htmlFor="ssh-key" className="font-semibold">SSH public key</label>
            <p id="ssh-help" className="mt-1 mb-2 text-sm text-muted">You connect to the GPU from a terminal. Paste the key from your file that ends in .pub. Never paste a private key.</p>
            <textarea id="ssh-key" className="input min-h-24 py-2 font-mono text-sm" spellCheck={false} autoComplete="off" placeholder="ssh-ed25519 AAAA…" value={sshKey} aria-invalid={keyTouched && Boolean(keyProblem)} aria-describedby="ssh-help ssh-problem" onBlur={() => setKeyTouched(sshKey !== "")} onChange={(event) => change(() => setSshKey(event.target.value))} />
            <p id="ssh-problem" className="mt-1 font-medium text-bad empty:hidden">{keyTouched ? keyProblem : null}</p>
            <details className="mt-1">
              <summary className="flex min-h-11 cursor-pointer items-center font-semibold">I do not have a key</summary>
              <p className="text-muted">Run <code className="font-mono text-sm">ssh-keygen -t ed25519</code> in PowerShell and press Enter at each question. Then run <code className="font-mono text-sm break-all">Get-Content ~/.ssh/id_ed25519.pub</code> and paste what it prints.</p>
            </details>
          </div>
        </div>

        <aside className="panel-lift grid gap-4 p-4 sm:p-7 lg:sticky lg:top-24">
          <h2 className="text-2xl font-bold">{held ? "Exact price" : "Your rental"}</h2>
          {offer && !minutesProblem ? (
            <dl className="divide-y divide-line">
              <Row label="GPU">{offer.gpuModel}</Row>
              <Row label="From">{PROVIDERS[offer.provider].name}</Row>
              <Row label="Time">{minutesLabel(minutes)}</Row>
              {held ? <Row label="You pay" strong>{usdg(fromUnits(held.amount))}</Row> : <Row label="About" strong>{usdg(Math.ceil((offer.pricePerHourUsd * minutes) / 0.6) / 100)}</Row>}
            </dl>
          ) : (
            <p className="text-muted">Choose a GPU and a length of time to see the price.</p>
          )}
          {VAULT_ADDRESS && <Choices legend="How do you want to pay?" options={PAYMENTS} value={payWith} onChange={(value) => !busy && setPayWith(value)} />}
          {address && (
            <p className="text-sm text-muted">
              {payWith === "usdg" ? `You have ${usdgBalance.data === null ? "–" : usdg(fromUnits(usdgBalance.data))}.` : market ? `You have ${credits(fromUnits(market.balance))} ${credit}.${needed !== null ? ` This takes about ${credits(fromUnits(needed))}.` : ""}` : ""}
            </p>
          )}
          {held && <p className="text-sm text-muted">Price held for {duration(held.expiresAt - now)}.{held.kind === "latens" ? " It includes storage and LATENS' fee." : ""}</p>}
          {short && (
            <Notice tone="warn">
              You do not have enough {payWith === "usdg" ? "USDG" : credit}. {payWith === "credits" ? <Link href={`/trade?credit=${credit}`} className="underline">Buy {credit}</Link> : "Add some, or choose less time."}
            </Notice>
          )}
          <button type="submit" className="btn btn-primary min-h-13 w-full text-lg" disabled={busy || (Boolean(address) && (!offer || Boolean(minutesProblem) || short))}>
            <BusyLabel busy={busy} working={step}>{!address ? "Connect Wallet to rent" : held ? `Pay ${usdg(fromUnits(held.amount))}` : "Get exact price"}</BusyLabel>
          </button>
          <ActionNotice status={status} />
          {launched && <Link href="/portfolio" className="btn btn-quiet">Open My GPUs</Link>}
          <p className="border-t border-line pt-4 text-sm leading-relaxed text-muted">
            {offer?.provider === "latens"
              ? "Your payment is locked in LATENS' own escrow contract. If no GPU arrives within 30 minutes, you can take all of it back from My GPUs."
              : "Texel takes the payment only after the GPU has started. Time you do not use stays with your wallet as Texel credits. A wallet can run one Texel GPU at a time."}
          </p>
        </aside>
      </form>
    </>
  );
}

"use client";

import { CREDITS, SEED_THRESHOLD } from "@/data/mockData";
import { addToPool } from "@/lib/engine";
import { credits, usd, usdg } from "@/lib/format";
import { perform, useAction, useAppState } from "@/lib/store";
import { CREDIT_SYMBOLS, type CreditSymbol, type Vault } from "@/lib/types";
import { useAuth } from "../auth";
import { ActionNotice, BusyLabel, PageLoading, PageTitle, SampleTag } from "../ui";

function PoolRow({ credit, vault }: { credit: CreditSymbol; vault: Vault }) {
  const { session, openSignIn } = useAuth();
  const { status, busy, run } = useAction();
  const progress = Math.min(100, (vault.feesAccrued / SEED_THRESHOLD) * 100);
  const ready = vault.feesAccrued >= SEED_THRESHOLD;
  const add = () => {
    if (!session) return openSignIn();
    void run(async () => {
      const added = await perform((state, now) => {
        const done = addToPool(state, credit, now);
        return { state: done.state, result: done.added };
      });
      return `${usdg(added)} of fees was added to the ${credit} pool.`;
    });
  };

  return (
    <li className="grid gap-5 p-4 sm:p-6">
      <div className="grid items-center gap-5 md:grid-cols-[9rem_1fr_1fr_11rem]">
        <div>
          <h2 className="text-xl font-extrabold">{credit}</h2>
          <p className="text-muted">{CREDITS[credit].gpu}</p>
        </div>
        <div>
          <div className="mb-2 flex flex-wrap justify-between gap-2">
            <span className="text-sm text-muted">Waiting to be added</span>
            <span className="font-bold">{usd(vault.feesAccrued)} of {usd(SEED_THRESHOLD, 0)}</span>
          </div>
          <div className="h-3 overflow-hidden rounded-full border border-control bg-sunken" role="progressbar" aria-label={`${credit} progress to the amount needed`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}>
            <div className="h-full bg-chart transition-[width] duration-500" style={{ width: `${progress}%` }} />
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-4">
          <div>
            <dt className="text-sm text-muted">Fees collected</dt>
            <dd className="font-bold">{usd(vault.feesCollected)}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted">Pool depth</dt>
            <dd className="font-bold">
              {vault.pool ? <>{usd(vault.pool.usdg, 0)}<span className="block text-sm font-medium text-muted">and {credits(Math.round(vault.pool.credits))} {credit}</span></> : "No pool yet"}
            </dd>
          </div>
        </dl>
        <div>
          <button type="button" className="btn btn-primary w-full" disabled={busy || !ready} onClick={add} aria-label={`Add to pool: ${credit}`}>
            <BusyLabel busy={busy} working="Adding">Add to pool</BusyLabel>
          </button>
          {!ready && <p className="mt-1 text-center text-sm text-muted">{usd(SEED_THRESHOLD - vault.feesAccrued)} to go</p>}
        </div>
      </div>
      <ActionNotice status={status} />
    </li>
  );
}

export function LiquidityView() {
  const state = useAppState();
  return (
    <>
      <PageTitle title="Grow the trading pools">Vault fees build up here. Once a credit reaches {usd(SEED_THRESHOLD, 0)}, anyone can move them into its trading pool. A deeper pool means better prices for larger trades.</PageTitle>
      <div className="mb-4 flex justify-end"><SampleTag /></div>
      {!state ? <PageLoading /> : <ul className="panel divide-y divide-line">{CREDIT_SYMBOLS.map((symbol) => <PoolRow key={symbol} credit={symbol} vault={state.vaults[symbol]} />)}</ul>}
      <section className="mt-8 max-w-3xl">
        <h2 className="text-xl font-bold">What happens when you press Add to pool?</h2>
        <p className="mt-2 leading-relaxed text-muted">
          Only collected fees move. Your own money is not used, and you do not earn anything for pressing the button. Half of the fees back new credits, and the other half is paired with those credits in the pool. This does not change the backing of existing credits.
        </p>
      </section>
    </>
  );
}

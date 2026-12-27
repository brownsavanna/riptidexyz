import type { Metadata } from "next";
import type { ReactNode } from "react";
import { LogoMark } from "@/components/Logo";
import { PageTitle, SampleTag } from "@/components/ui";
import { SITE } from "@/config/site";
import { AUTO_REFUND_MS, CREDITS, PLACEHOLDER_CONTRACTS, RESERVATION_FEE_RATE, RESERVATION_MINUTES, SEED_THRESHOLD } from "@/data/mockData";
import { DEPOSIT_RATE, POOL_FEE, VAULT_FEE } from "@/lib/math";
import { robinhoodTestnetChain } from "@/lib/testnet";
import { CREDIT_SYMBOLS } from "@/lib/types";
import { VAULT_ADDRESS } from "@/lib/vault";

export const metadata: Metadata = { title: "Docs" };

const share = (rate: number) => `${Number((rate * 100).toFixed(4))}%`;

const SECTIONS = [
  ["how-it-works", "How it works"],
  ["fees", "Fees"],
  ["renting", "Redeeming for a GPU"],
  ["refunds", "Escrow and refunds"],
  ["operators", "Operator rules"],
  ["owner", "What the owner can do"],
  ["risks", "Risks"],
  ["contracts", "Contracts"],
  ["api", "Agent API"],
] as const;

function Section({ id, children }: { id: (typeof SECTIONS)[number][0]; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 border-t border-line pt-8">
      <h2 className="mb-4 text-3xl font-bold">{SECTIONS.find(([key]) => key === id)?.[1]}</h2>
      <div className="grid gap-4 leading-relaxed">{children}</div>
    </section>
  );
}

function Facts({ rows }: { rows: readonly (readonly [string, ReactNode])[] }) {
  return (
    <dl className="panel divide-y divide-line">
      {rows.map(([term, detail]) => (
        <div key={term} className="grid gap-1 p-4 sm:grid-cols-[13rem_1fr] sm:gap-4">
          <dt className="font-bold">{term}</dt>
          <dd className="min-w-0 break-words text-muted">{detail}</dd>
        </div>
      ))}
    </dl>
  );
}

const Bullets = ({ items }: { items: string[] }) => <ul className="grid list-disc gap-2 pl-5 marker:text-accent">{items.map((item) => <li key={item}>{item}</li>)}</ul>;
const Code = ({ children }: { children: string }) => <pre className="rounded-2xl border border-line bg-raised p-4 font-mono text-sm leading-relaxed break-words whitespace-pre-wrap">{children}</pre>;

export default function DocsPage() {
  return (
    <>
      <PageTitle title={`How ${SITE.wordmark} works`}>A plain-English guide to credits, rentals, fees, refunds and risks. It describes the planned first version. {VAULT_ADDRESS ? "Only the test Vault is live, on the testnet." : "Nothing here is live yet."}</PageTitle>
      <div className="grid items-start gap-10 lg:grid-cols-[14rem_1fr]">
        <nav aria-label="On this page" className="panel p-2 lg:sticky lg:top-24">
          <LogoMark className="mt-2 mb-1 ml-3 size-10" />
          {SECTIONS.map(([id, label]) => (
            <a key={id} href={`#${id}`} className="flex min-h-11 items-center rounded-full px-4 font-medium text-muted transition-colors hover:bg-blush hover:text-blush-ink">{label}</a>
          ))}
        </nav>
        <div className="grid min-w-0 gap-10 lg:max-w-3xl">
          <Section id="how-it-works">
            <p>There are five credits, one for each type of GPU. Each has its own separate reserve of USDG, a digital dollar. On the test network, a test version with no value is used.</p>
            <Facts rows={CREDIT_SYMBOLS.map((symbol) => [symbol, `${CREDITS[symbol].gpu} with ${CREDITS[symbol].memory} of memory. ${CREDITS[symbol].goodFor}.`] as const)} />
            <p>A credit&apos;s backing is its USDG reserve divided by the credits in supply. If a reserve holds 2,000 USDG and there are 1,000 credits, each credit is backed by 2 USDG.</p>
            <p className="rounded-2xl bg-blush p-5 text-xl leading-snug font-bold tracking-tight">Backing does not follow GPU rental prices. The amount of GPU time a credit buys does.</p>
            <p>If a credit is backed by 2 USDG and a GPU costs 4 USDG an hour, one credit buys 30 minutes. If the price drops to 2 USDG, the same credit buys an hour.</p>
          </Section>

          <Section id="fees">
            <Facts
              rows={[
                ["Buy at the Vault", <>{share(VAULT_FEE)}. Credits you get = USDG in × (1 − 0.0025) ÷ backing.</>],
                ["Redeem at the Vault", <>{share(VAULT_FEE)}. USDG you get = credits × backing × (1 − 0.0025).</>],
                ["Swap on Uniswap v3", <>{share(POOL_FEE)} pool fee. The pool price can differ from the backing.</>],
                ["Reserve a GPU", <>{share(RESERVATION_FEE_RATE)} of the rental price. This is a sample value and is not final.</>],
                ["Network fees", "Planned to be covered for you."],
              ]}
            />
            <p>Vault fees are set aside for the trading pools. When a credit has collected {SEED_THRESHOLD} USDG, anyone can press Add to pool. That amount is also a sample value.</p>
          </Section>

          <Section id="renting">
            <p>Choose a credit, the hours and an operator. You see the full price before you sign in. When you press Launch GPU, your credits are redeemed for USDG at the Vault, that USDG is locked in escrow, and the GPU starts. It is one step, so you never end up with redeemed credits and no GPU order.</p>
            <p>You can also pay with USDG and keep your credits.</p>
            <Facts
              rows={[
                ["Paid", "Your payment and the operator's deposit are locked in escrow."],
                ["Starting", "The operator prepares the GPU and it goes through a health check."],
                ["Running", "The check passed. You have your Jupyter link or SSH command."],
                ["Ended", "The time ran out, or you ended early."],
                ["Refunded", "The GPU failed, or a reservation was not used."],
              ]}
            />
            <p>You can also hold a GPU for {RESERVATION_MINUTES} minutes and start it later from My GPUs.</p>
          </Section>

          <Section id="refunds">
            <p>Escrow is a locked holding account. Neither you nor the operator can take money out until the rental has an outcome.</p>
            <Facts
              rows={[
                ["GPU fails its health check", "You get back the full rental price and reservation fee, plus the operator's whole deposit."],
                ["GPU fails while running", "You get back the reservation fee and all unused time, plus the operator's whole deposit. The operator is paid for the time that worked."],
                ["You end early", "You get back unused time. The operator keeps the reservation fee and gets the deposit back."],
                ["You do not use a reservation", "You get back the rental price. The operator keeps the reservation fee and gets the deposit back."],
                ["Rental finishes normally", "The operator is paid in full and gets the deposit back."],
              ]}
            />
            <p>Refunds are automatic. Running GPUs are checked every {AUTO_REFUND_MS / 1_000} seconds, and a failure is refunded from escrow without you asking. You can also press Claim refund in My GPUs to get it sooner. Unused time is counted from when the GPU failed.</p>
          </Section>

          <Section id="operators">
            <Bullets
              items={[
                "Operators are independent companies that supply the GPUs. They must be verified before they can list one.",
                `For each rental, the operator locks a deposit worth ${share(DEPOSIT_RATE)} of the full rental price.`,
                "Every GPU must pass a health check before it is handed over.",
                "An operator who fails to deliver loses the deposit to the renter.",
              ]}
            />
            <p>The operators in this prototype are made up. {SITE.name} has no operator partners yet.</p>
          </Section>

          <Section id="owner">
            <p>This is the planned design. So far only the test Vault and its test tokens have been written. The Vault is in <code className="font-mono text-sm break-all">contracts/src/RiptydeVault.sol</code>. It has not been audited, and it has no owner, so nobody has the powers below. {VAULT_ADDRESS ? "It is live on the testnet." : "It is not live here. It goes live when its address is set in NEXT_PUBLIC_VAULT_ADDRESS."} The rental escrow and settlement contracts have not been written yet.</p>
            <Facts
              rows={[
                ["The owner could", "Pause new credit purchases, approve or remove operators, and change fees within a fixed limit."],
                ["The owner could not", "Take USDG from a reserve, create unbacked credits, stop you redeeming, or take money from escrow."],
              ]}
            />
            <p>There is no {SITE.name} platform token.</p>
          </Section>

          <Section id="risks">
            <Bullets
              items={[
                "Smart contracts can have bugs. The test Vault has not been audited, and the rental escrow and settlement contracts have not been written yet.",
                "A credit is not a promise of a fixed number of GPU hours. If rental prices rise, it buys less time.",
                "USDG is run by its issuer, which can freeze or change it. If it loses its value, so does the backing.",
                "Uniswap prices can move away from the backing, especially for large trades.",
                "Operators can fail. The deposit adds some compensation but may not cover lost work, so save often.",
                "Deciding that a GPU has failed relies on a health check that runs outside the blockchain.",
              ]}
            />
          </Section>

          <Section id="contracts">
            <p>The app is set up only for {robinhoodTestnetChain.name}, chain ID {robinhoodTestnetChain.id}. The planned main network is Robinhood Chain, chain ID 4663. This prototype cannot connect to it.</p>
            {VAULT_ADDRESS ? (
              <>
                <p>The test Vault is live on the testnet. It creates its own test USDG and the five credits, has no owner, and has not been audited. Test USDG is free, has no value and is not the real USDG.</p>
                <p><a className="inline-flex min-h-11 items-center font-mono text-sm break-all underline" href={`${robinhoodTestnetChain.blockExplorers.default.url}/address/${VAULT_ADDRESS}`} target="_blank" rel="noreferrer">{VAULT_ADDRESS}</a></p>
                <p className="font-semibold">The addresses below are placeholders, so never send anything to them.</p>
              </>
            ) : (
              <p className="font-semibold">Nothing has been deployed. Every address below is a placeholder, so never send anything to it.</p>
            )}
            <Facts rows={PLACEHOLDER_CONTRACTS.filter(({ name }) => !VAULT_ADDRESS || (name !== "Test USDG" && name !== "Credit Vault")).map(({ name, purpose, address }) => [name, <>{purpose}.<code className="mt-1 block font-mono text-sm break-all">{address}</code><strong className="text-warn">Placeholder, not deployed</strong></>] as const)} />
          </Section>

          <Section id="api">
            <p>AI agents can compare, rent and refund GPUs without using these pages. You can try it now with sample data. It takes no real payment and starts no real GPU.</p>
            <p>To keep your rentals to yourself, send a key with every rental request, as <code className="font-mono text-sm">Authorization: Bearer your-key</code> or <code className="font-mono text-sm">X-Agent-Key: your-key</code>. Only the same key can see, start or refund them. While this is an open demo, you can make up any key, and requests without one share the same rentals. If access is limited to approved keys, other requests get a 401 answer.</p>
            <div><SampleTag /></div>
            <h3 className="text-xl font-bold">1. Compare operators</h3>
            <Code>{`GET /api/v1/offers?gpu=H100&hours=4`}</Code>
            <h3 className="text-xl font-bold">2. Rent a GPU in one request</h3>
            <Code>{`POST /api/v1/rentals
Content-Type: application/json
Authorization: Bearer your-key
Idempotency-Key: a-unique-id-for-this-order

{
  "gpu": "H100",
  "hours": 4,
  "operatorId": "sample-operator-c",
  "payWith": "credits",
  "maxPayment": 4,
  "access": "jupyter"
}`}</Code>
            <p>The unique ID stops a repeated request from paying twice. The maximum payment stops an agent from paying more than it agreed to. It is in credits or USDG, whichever the agent pays with.</p>
            <p>To use an SSH key, set access to &quot;ssh&quot; and add &quot;sshPublicKey&quot;. To reserve a GPU instead of starting it, add &quot;start&quot;: &quot;later&quot;.</p>
            <h3 className="text-xl font-bold">3. Start a reserved GPU</h3>
            <Code>{`POST /api/v1/rentals/{id}/start`}</Code>
            <h3 className="text-xl font-bold">4. Check on a rental</h3>
            <Code>{`GET /api/v1/rentals/{id}`}</Code>
            <p>The answer includes the status, the end time, the connection details and any refund.</p>
            <h3 className="text-xl font-bold">5. Ask for a refund</h3>
            <Code>{`POST /api/v1/rentals/{id}/refund`}</Code>
            <p>Failures are refunded automatically, so this only speeds things up. To try one, add &quot;simulateFailure&quot;: true in step 2, and the GPU will fail its health check.</p>
            <p>Agent rentals use a separate sample account, so they do not appear in My GPUs. They are kept in the memory of one server and are cleared when it restarts. A website on serverless hosting must send them to the standalone backend with BACKEND_URL, or they can disappear between requests.</p>
          </Section>
        </div>
      </div>
    </>
  );
}

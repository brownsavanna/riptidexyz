import type { Metadata } from "next";
import type { ReactNode } from "react";
import { LogoMark } from "@/components/Logo";
import { ExternalLink, PageTitle } from "@/components/ui";
import { SITE } from "@/config/site";
import { ESCROW_ADDRESS, PROVIDERS, USDG_ADDRESS, VAULT_ADDRESS, explorerAddress, robinhoodChain } from "@/config/network";
import { CREDITS, CREDIT_SYMBOLS } from "@/data/credits";

export const metadata: Metadata = { title: "Docs" };

const SECTIONS = [
  ["how-it-works", "How it works"],
  ["fees", "Fees"],
  ["renting", "Renting a GPU"],
  ["refunds", "Refunds"],
  ["escrow", "The rental escrow"],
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

const Address = ({ value }: { value: string }) => <ExternalLink href={explorerAddress(value)} className="inline-flex min-h-11 items-center font-mono text-sm break-all underline">{value}</ExternalLink>;
const Mono = ({ children }: { children: string }) => <code className="font-mono text-sm break-words">{children}</code>;

export default function DocsPage() {
  return (
    <>
      <PageTitle title={`How ${SITE.wordmark} works`}>A plain-English guide to credits, rentals, fees, refunds and risks on {robinhoodChain.name}.</PageTitle>
      <div className="grid items-start gap-10 lg:grid-cols-[14rem_1fr]">
        <nav aria-label="On this page" className="panel p-2 lg:sticky lg:top-24">
          <LogoMark className="mt-2 mb-1 ml-3 size-10" />
          {SECTIONS.map(([id, label]) => (
            <a key={id} href={`#${id}`} className="flex min-h-11 items-center rounded-full px-4 font-medium text-muted transition-colors hover:bg-blush hover:text-blush-ink">{label}</a>
          ))}
        </nav>
        <div className="grid min-w-0 gap-10 lg:max-w-3xl">
          <Section id="how-it-works">
            <p>{SITE.name} does two things. It shows live GPUs from Texel and LATENS and lets you rent them from your own wallet. It also has five credits, one for each type of GPU, that you can hold and redeem.</p>
            <Facts rows={CREDIT_SYMBOLS.map((symbol) => [symbol, `${CREDITS[symbol].gpu}. ${CREDITS[symbol].goodFor}.`] as const)} />
            <p>Each credit has its own reserve of USDG, a digital dollar. Its backing is that reserve divided by the credits in supply. If a reserve holds 2,000 USDG and there are 1,000 credits, each is backed by about 2 USDG. The Vault&apos;s formula also counts 1,000 credits at the starting price that nobody owns, which keeps the price steady while a reserve is small.</p>
            <p className="rounded-2xl bg-blush p-5 text-xl leading-snug font-bold tracking-tight">Backing does not follow GPU rental prices. The amount of GPU time a credit buys does.</p>
            <p>If a credit is backed by 2 USDG and a GPU costs 4 USDG an hour, one credit buys 30 minutes. If the price drops to 2 USDG, the same credit buys an hour.</p>
          </Section>

          <Section id="fees">
            <Facts
              rows={[
                ["Buy at the Vault", "0.25% of what you pay."],
                ["Redeem at the Vault", "0.25% of what your credits are worth."],
                ["Rent from Texel", "Texel's price. We add nothing."],
                ["Rent from LATENS", "LATENS' price, which includes storage and its own fee. We add nothing."],
                ["Network fees", `A small amount of ETH on ${robinhoodChain.name}. Paying Texel with USDG needs only a signature, so it costs none.`],
              ]}
            />
            <p>The Vault fee is how {SITE.name} earns money. When the Vault opens, all of it goes to {SITE.name}. It is counted apart from the reserves, so collecting it never touches the USDG that backs your credits. The owner can choose to leave part of the fee, or all of it, in the reserve of the credit that was traded, where it raises the backing.</p>
            <p>The owner can change the Vault fee, but never above 2%. The Trade page always shows the current fee, and the Reserves page shows how it is split.</p>
          </Section>

          <Section id="renting">
            <p>Choose a GPU, a length of time and your SSH public key. We ask the provider for the exact price and show it to you. Nothing is paid until you approve that amount in your wallet. We never hold your money or your keys.</p>
            <Facts
              rows={[
                ["Texel", "You sign one USDG payment for the exact amount. Texel starts the GPU first and takes the payment after, so a GPU that is not free costs nothing."],
                ["LATENS", "You lock the exact amount in LATENS' own escrow contract. LATENS then starts the GPU."],
                ["With credits", "Your credits are redeemed at the Vault first. The USDG arrives in your wallet, and your wallet pays the provider. If the second step fails, you keep the USDG."],
              ]}
            />
            <p>The Vault does not send USDG straight to a provider. Texel and LATENS credit the wallet that pays them, so money sent by a contract would not buy you a GPU.</p>
            <p>My GPUs keeps your connection details in your browser only. Keep a note of the rental id if you change device.</p>
          </Section>

          <Section id="refunds">
            <Facts
              rows={[
                ["Texel GPU does not start", "Nothing is charged."],
                ["You end a Texel rental early", "Time you did not use stays with your wallet as Texel credits. You can use or refund them at texel.run."],
                ["LATENS GPU does not arrive", "Thirty minutes after you paid, LATENS' contract lets your wallet take the whole payment back. My GPUs has a button for it."],
                ["A GPU stops working", "Contact the provider. Texel and LATENS set their own rules, and we cannot refund a payment made to them."],
              ]}
            />
          </Section>

          <Section id="escrow">
            <p>{SITE.name} has its own escrow contract for GPU operators that agree to be paid through it. Texel and LATENS do not use it. {ESCROW_ADDRESS ? "It is live, and" : "It is not live yet, and"} no operator is signed up with us.</p>
            <Facts
              rows={[
                ["Reserved", "The full price is locked, along with any deposit the operator agreed to put up."],
                ["Active", "The arbiter confirmed that the GPU passed its health check."],
                ["Ended", "The operator is paid for the time that was used. The rest goes back to the renter, and the deposit goes back to the operator."],
                ["Refunded", "If the GPU never started, both sides get everything back. If it failed its health check, the renter also gets the operator's deposit."],
              ]}
            />
            <p>A GPU can be held for up to 7 days before it starts. If a started rental is never settled, either side can release it after 60 days, and the renter gets the full price back.</p>
          </Section>

          <Section id="owner">
            <Facts
              rows={[
                ["The owner can", `Pause buying and new escrow rentals, change the Vault fee up to 2%, choose how much of that fee goes to ${SITE.name} and which wallet receives it, set the purchase limits, keep the list of approved providers, and choose the arbiter.`],
                ["The owner cannot", "Take USDG out of a reserve or the escrow, create credits without payment, or stop you redeeming."],
                ["The arbiter can", "Decide when an escrow rental started, how much of its price the operator earned, and whether the GPU failed. The money can only go to that renter and that operator."],
              ]}
            />
            <p>There is no {SITE.name} platform token.</p>
          </Section>

          <Section id="risks">
            <Bullets
              items={[
                "The Vault and the escrow contract have not been audited. A bug could lose the money in them, so only use what you can afford to lose.",
                "Payments are real and cannot be undone.",
                "A credit is not a promise of a fixed number of GPU hours. If rental prices rise, it buys less time.",
                "Buying and redeeming each cost a fee, so redeeming straight away returns less than you paid.",
                "USDG is run by its issuer, which can freeze or change it. If it loses its value, so does the backing.",
                "Texel and LATENS are separate companies. They set their own prices and can change or stop their service.",
                "In the escrow contract, the arbiter's decision is trusted and is made outside the blockchain.",
              ]}
            />
          </Section>

          <Section id="contracts">
            <p>Everything runs on {robinhoodChain.name}, chain ID {robinhoodChain.id}. Check an address here before you send anything to it.</p>
            <Facts
              rows={[
                ["Vault", VAULT_ADDRESS ? <Address value={VAULT_ADDRESS} /> : "Not live yet"],
                ["Rental escrow", ESCROW_ADDRESS ? <Address value={ESCROW_ADDRESS} /> : "Not live yet"],
                ["USDG", <Address key="usdg" value={USDG_ADDRESS} />],
                ["Texel credits", <Address key="texel" value={PROVIDERS.texel.payTo} />],
                ["LATENS escrow", <Address key="latens" value={PROVIDERS.latens.payTo} />],
              ]}
            />
            <p>The source is in <Mono>contracts/src/RiptydeVault.sol</Mono> and <Mono>contracts/src/RentalEscrow.sol</Mono>. Neither has been audited.</p>
          </Section>

          <Section id="api">
            <p>AI agents can compare and rent GPUs without using these pages. The agent pays from its own wallet, so this API never needs a private key. Payments are real.</p>
            <h3 className="text-xl font-bold">1. Compare live GPUs</h3>
            <Code>{`GET /api/v1/gpu/offers?provider=all&sku=SURGE`}</Code>
            <p>No key is needed. The provider can be texel, latens or all. The sku is optional. Rent only offers where <Mono>available</Mono> is true. The others are listed for comparison.</p>
            <h3 className="text-xl font-bold">2. Ask for the price</h3>
            <Code>{`POST /api/v1/gpu/rent
Content-Type: application/json
Authorization: Bearer your-agent-key
Idempotency-Key: a-unique-id-for-this-order

{
  "provider": "texel",
  "offerId": "h100-pcie",
  "minutes": 60,
  "maxUsd": 5,
  "sshPublicKey": "ssh-ed25519 AAAA..."
}`}</Code>
            <p>The answer is 402 Payment Required, with the provider&apos;s own payment request. We check that it asks for USDG, goes to the provider&apos;s known address and is not above your <Mono>maxUsd</Mono>. For LATENS, use whole hours and add the paying wallet as <Mono>X-Latens-Wallet</Mono>.</p>
            <h3 className="text-xl font-bold">3. Pay and send it again</h3>
            <Facts
              rows={[
                ["Texel", <>Sign the payment in the <Mono>PAYMENT-REQUIRED</Mono> header (x402 version 2) and send it back as <Mono>PAYMENT-SIGNATURE</Mono>.</>],
                ["LATENS", <>Lock the amount in LATENS&apos; escrow, then send <Mono>X-Payment</Mono> with the quote id and transaction hash as base64 JSON.</>],
              ]}
            />
            <p>Keep the body and the Idempotency-Key the same. A repeated request then returns the first result instead of paying twice. If a payment never got a clear answer, a different payment for the same order is refused with 409.</p>
            <h3 className="text-xl font-bold">4. Check on a rental, or end it</h3>
            <Code>{`GET /api/v1/gpu/rentals/{id}
POST /api/v1/gpu/rentals/{id}/end`}</Code>
            <p>Only the key that made a rental can see or end it. Only Texel rentals can be ended early. Rentals are remembered until the server restarts, so save the full answer from step 3.</p>
            <h3 className="text-xl font-bold">Direct access</h3>
            <p><Mono>/api/texel/*</Mono> and <Mono>/api/latens/*</Mono> pass requests to each provider&apos;s public API. Cookies and Authorization headers are never passed on. To read a LATENS rental, send its token as <Mono>X-Latens-Rental-Token</Mono>.</p>
          </Section>
        </div>
      </div>
    </>
  );
}

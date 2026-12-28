import type { Metadata } from "next";
import { Bullets, Fact, LegalPage, type LegalSection } from "@/components/prose";
import { robinhoodChain } from "@/config/network";
import { SITE } from "@/config/site";

export const metadata: Metadata = { title: "Terms" };

const SECTIONS: readonly LegalSection[] = [
  [
    "Who we are",
    <p key="a">{SITE.name} is run by <Fact name="operator" gap="legal name of the operator" />, <Fact name="address" gap="postal address" /> (&quot;we&quot;, &quot;us&quot;). You can reach us at <Fact name="email" gap="contact email" />. {SITE.name} is independent. It is not affiliated with, or endorsed by, Robinhood, Texel, LATENS or the issuer of USDG.</p>,
  ],
  [
    "Accepting these terms",
    <>
      <p>These terms are an agreement between you and us. By connecting a wallet, buying or redeeming credits, renting a GPU or using our API, you accept them. If you do not agree, do not use {SITE.name}.</p>
      <p>The Privacy page explains how we handle personal data.</p>
    </>,
  ],
  [
    "Who may use the service",
    <>
      <p>You may use {SITE.name} only if all of these are true:</p>
      <Bullets
        items={[
          "You are at least 18 years old and able to enter into a contract.",
          "Using the service is legal where you live.",
          "You are not subject to sanctions, and you are not acting for anyone who is.",
          "If you act for a company, you have the authority to bind it.",
        ]}
      />
      <p>You may not use {SITE.name} from, or for anyone in, <Fact name="excluded" gap="excluded countries, or “any country where it is prohibited”" />.</p>
    </>,
  ],
  [
    "What the service does",
    <>
      <p>{SITE.name} is a website and an API that let you:</p>
      <Bullets
        items={[
          `buy and redeem GPU credits through the Vault, a smart contract on ${robinhoodChain.name};`,
          "see GPUs offered by Texel and LATENS, and pay those providers directly from your own wallet; and",
          "see trades and payments that are recorded on the public blockchain.",
        ]}
      />
      <p>We never hold your wallet, your private keys or your recovery phrase, and we cannot move funds out of your wallet. USDG paid for credits is held by the Vault contract. We cannot reverse a transaction once the network has confirmed it.</p>
    </>,
  ],
  [
    "Credits",
    <>
      <p>There are five credits: SURGE, CREST, SWELL, EDDY and DRIFT. Each is a token with its own USDG reserve in the Vault. You can redeem a credit at the Vault for USDG, at the price the contract works out at that moment, less the fee.</p>
      <Bullets
        items={[
          "A credit is not a promise of a fixed number of GPU hours, or of a particular GPU.",
          "A credit is not a share, a loan to us, a deposit or a bank account. It gives you no ownership of, vote in or income from our business.",
          "Credits are meant for paying for GPU time. We do not offer them as an investment, and we make no promise that they will hold or gain value.",
          "Credits are not covered by any deposit insurance or investor compensation scheme.",
        ]}
      />
    </>,
  ],
  [
    "Fees",
    <>
      <p>The Vault charges a fee when you buy and when you redeem. The current rate is shown on the Trade page before you confirm. We can change it, but the contract does not allow a fee above 2%. A change applies only to trades made after it.</p>
      <p>We add nothing to the prices of Texel or LATENS. You also pay any network fee in ETH. Network fees go to the network, not to us, and are not refunded, even when a transaction fails.</p>
      <p>You are responsible for any tax on your use of the service.</p>
    </>,
  ],
  [
    "Renting GPUs",
    <>
      <p>Texel and LATENS are separate businesses. When you rent a GPU, your contract for that GPU is with the provider, and its own terms apply. We show you the offer, pass on your order and check that the payment request goes to the provider&apos;s known address. We do not own, run or inspect the GPUs.</p>
      <Bullets
        items={[
          "The provider is responsible for the GPU, its availability, its security and any refund.",
          "Your access details are saved only in the browser you used. If you clear that browser's data or change device, we cannot recover them.",
          "Save your own work before a rental ends. A provider may delete everything on the GPU when it does.",
        ]}
      />
    </>,
  ],
  [
    "Refunds and cancellation",
    <>
      <p>Transactions on a blockchain are final. We do not refund credit purchases, but you can redeem your credits at the Vault. Rental refunds follow the rules of the provider you paid. The Docs page describes how each one works.</p>
      <p>Where the law gives you a right to cancel, a service that you ask to start straight away may end that right once it has been fully supplied. Nothing in this section removes a right that the law does not let you give up.</p>
    </>,
  ],
  [
    "What you must not do",
    <Bullets
      key="a"
      items={[
        "Break the law, launder money, finance terrorism or avoid sanctions.",
        "Use a rented GPU to attack, scan or break into systems, spread malware, or create illegal content.",
        "Break a provider's own rules.",
        "Attack, overload or try to get around the limits of the website, the API or the contracts. You may research security in good faith if you use only your own funds, harm nobody and tell us promptly what you find.",
        "Pretend to be us, or suggest that we endorse you.",
      ]}
    />,
  ],
  [
    "The API and automated agents",
    <p key="a">If you let software or an AI agent use our API, you are responsible for everything it does, including every payment it makes. Keep its API key secret and give it only funds you can afford to lose. We may limit or block access to protect the service.</p>,
  ],
  [
    "What we can change or stop",
    <>
      <p>As the owner of the Vault contract, we can pause new purchases, change the fee within its limit, change who receives it, change the purchase limits and change the list of approved providers. The contract does not let us take USDG out of the reserves that back credits, create credits without payment, or stop you redeeming.</p>
      <p>We may change, suspend or close the website or API at any time. If we do, the Vault stays on the blockchain and credits can still be redeemed directly at the contract.</p>
    </>,
  ],
  [
    "No advice",
    <p key="a">Nothing on {SITE.name} is financial, investment, legal or tax advice. Prices, backing and scoreboards are for information and can be late or wrong. What the blockchain records is what counts.</p>,
  ],
  [
    "No warranties",
    <p key="a">As far as the law allows, the service is provided &quot;as is&quot; and &quot;as available&quot;. We do not promise that it will be uninterrupted, secure or free of errors, or that it will suit your purpose. The smart contracts have not been independently audited.</p>,
  ],
  [
    "Our liability",
    <>
      <p>Nothing in these terms limits liability for fraud, for death or personal injury caused by negligence, or for anything else that the law does not allow us to limit.</p>
      <p>Otherwise, as far as the law allows, we are not liable for:</p>
      <Bullets
        items={[
          "losses caused by Texel, LATENS, the USDG issuer, your wallet, the blockchain or any other third party;",
          "a lost or stolen private key, recovery phrase, access detail or device;",
          "a change in the value of USDG, ETH, credits or GPU time;",
          "lost data, lost profit or lost business; or",
          "losses that neither of us could reasonably have expected.",
        ]}
      />
      <p>Our total liability to you is limited to <Fact name="liabilityCap" gap="limit, such as “the Vault fees you paid in the previous 12 months”" />.</p>
    </>,
  ],
  [
    "Claims caused by your use",
    <p key="a">If you use {SITE.name} in the course of a business, you agree to cover our reasonable losses and costs from claims by others that arise because you broke these terms or the law. This section does not apply to consumers.</p>,
  ],
  [
    "Changes to these terms",
    <p key="a">We may update these terms. We will post the new version here with its date, and will give reasonable notice on the website of any important change. A change does not affect transactions already made. If you do not agree to a change, stop using the service. You can still redeem your credits.</p>,
  ],
  [
    "Law and disputes",
    <>
      <p>Please contact us first, so we can try to put things right. These terms are governed by <Fact name="law" gap="governing law" />, and disputes are decided by <Fact name="courts" gap="courts or arbitration body" />.</p>
      <p>If you are a consumer, you keep the protection of the mandatory laws of the country you live in, and any right to bring a claim there.</p>
    </>,
  ],
  [
    "General",
    <p key="a">If part of these terms cannot be enforced, the rest still applies. If we do not enforce a term straight away, we can still do so later. You may not transfer this agreement without our consent, although you may transfer credits. These terms are the whole agreement between us about {SITE.name}.</p>,
  ],
];

export default function TermsPage() {
  return <LegalPage title="Terms of use" intro={`The agreement between you and us when you use ${SITE.name}. Please read it before you connect a wallet.`} sections={SECTIONS} />;
}

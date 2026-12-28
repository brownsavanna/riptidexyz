import type { Metadata } from "next";
import { Bullets, Fact, Facts, LegalPage, type LegalSection } from "@/components/prose";
import { robinhoodChain } from "@/config/network";
import { SITE } from "@/config/site";

export const metadata: Metadata = { title: "Privacy" };

const SECTIONS: readonly LegalSection[] = [
  [
    "Who is responsible",
    <p key="a"><Fact name="operator" gap="legal name of the operator" />, <Fact name="address" gap="postal address" />, decides how personal data is used on {SITE.name}. For any privacy question or request, write to <Fact name="email" gap="contact email" />.</p>,
  ],
  [
    "The short version",
    <Bullets
      key="a"
      items={[
        "You do not create an account. We do not ask for your name, email address or identity documents.",
        "We do not use advertising, analytics or tracking tools, and our pages set no cookies of their own.",
        "We do not sell personal data.",
        "We never see your private keys or recovery phrase. Never send them to anyone, including us.",
        "Anything you do on the blockchain is public and permanent.",
      ]}
    />,
  ],
  [
    "What we handle, and why",
    <>
      <Facts
        rows={[
          ["Wallet address", "To show your balances, prepare your transactions and pass a rental order to a provider that needs it."],
          ["Rental orders", "The GPU, the length of time, your SSH public key, payment proof and the provider's answer. They pass through our servers to the provider you chose, so it can start the GPU."],
          ["API use", "If you use our API with a key, our server keeps a fingerprint of the key and your recent orders in its memory. This stops a repeated request from paying twice."],
          ["Technical data", "Your IP address, browser type and the time and address of each request. Our hosting companies receive these to deliver the site, keep it secure and fix faults."],
          ["Messages", "What you send us when you contact us, so we can answer."],
        ]}
      />
      <p>An SSH public key can end with a name or email address that was added when it was made. You can delete that last part before you paste the key.</p>
    </>,
  ],
  [
    "Our legal reasons",
    <Facts
      key="a"
      rows={[
        ["To provide what you ask for", "Showing balances, preparing transactions and passing on rental orders."],
        ["Our legitimate interests", "Keeping the service secure, stopping double payments, fixing faults and answering messages."],
        ["Legal duties", "Keeping or sharing information when the law requires it."],
      ]}
    />,
  ],
  [
    "What stays in your browser",
    <>
      <p>These are saved in your browser&apos;s own storage. The site cannot remember your choices or show your rentals without them:</p>
      <Bullets
        items={[
          "your light or dark theme;",
          "which wallet you last connected, and the keys for a phone wallet's connection; and",
          "your rentals, including their ids, access tokens and, for LATENS, the order with your SSH public key.",
        ]}
      />
      <p>Anyone who can use your browser can see your rentals there. Clearing this site&apos;s data in your browser deletes all of it, and we cannot bring it back.</p>
    </>,
  ],
  [
    "Who receives data",
    <>
      <Facts
        rows={[
          ["Vercel", "Hosts the website."],
          ["Railway", "Hosts the server that answers our API and passes on rental orders."],
          ["Texel and LATENS", "Receive your order when you ask them for a price or rent from them. They use it under their own privacy policies."],
          [`${robinhoodChain.name}`, "Your browser reads balances and trades directly from the network's connection point, which can see your IP address and the wallet address you look up. Your transactions are published on the blockchain."],
          ["WalletConnect", "Only if you connect a wallet app on your phone. It passes encrypted messages between this site and your wallet, and can see your IP address and which site and wallet are connecting."],
          ["Your wallet app", "Handles your keys and signatures under its own privacy policy."],
          ["Authorities and advisers", "Only when the law requires it, or when we need to protect legal rights."],
        ]}
      />
      <p>Links to other sites, such as the Blockscout explorer, take you to services that we do not run.</p>
    </>,
  ],
  [
    "Data in other countries",
    <p key="a">These companies may handle data outside your country, including in the United States. Where the law requires protection for that transfer, such as standard contract clauses, we rely on it. Write to us for details.</p>,
  ],
  [
    "The blockchain is permanent",
    <p key="a">Trades and payments, with the wallet addresses, amounts and times, are recorded on a public blockchain that we do not control. We cannot change or delete them. If someone can link a wallet address to you, they can see its whole history.</p>,
  ],
  [
    "How long data is kept",
    <Facts
      key="a"
      rows={[
        ["Rental orders from the website", "Passed on straight away. Our own code does not store them."],
        ["Recent API orders and rentals", "In server memory only, until newer ones replace them or the server restarts."],
        ["Hosting logs", "For as long as each hosting company's own rules and our plan with it set."],
        ["Messages to us", "For as long as we need them to help you, or as the law requires."],
        ["Data in your browser", "Until you clear it."],
        ["Blockchain records", "Permanently."],
      ]}
    />,
  ],
  [
    "Your rights",
    <>
      <p>Depending on where you live, you may have the right to ask for a copy of your personal data, to have it corrected or deleted, to limit or object to its use, and to receive it in a form you can reuse. Write to us to use these rights. We may need you to prove that a wallet or message is yours.</p>
      <p>You can also complain to the data protection authority where you live. These rights cannot reach data on the blockchain, or data held by a provider on its own account.</p>
    </>,
  ],
  [
    "Security",
    <p key="a">Connections to the site are encrypted, API keys are kept only as fingerprints, and we do not store payment details or private keys. No service is perfectly secure, so protect your device and your wallet.</p>,
  ],
  ["Children", <p key="a">{SITE.name} is not for anyone under 18, and we do not knowingly handle their data.</p>],
  ["Changes to this page", <p key="a">We will post any new version here with its date, and will give reasonable notice on the website of any important change.</p>],
];

export default function PrivacyPage() {
  return <LegalPage title="Privacy" intro={`What ${SITE.name} does with personal data, and what it never collects.`} sections={SECTIONS} />;
}

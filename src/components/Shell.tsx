"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { SITE } from "@/config/site";
import { EXPIRY_ALERT_MINUTES } from "@/data/mockData";
import { resetSampleData, setFailNextAction, setFailNextHealthCheck, useAppState, useFailNextAction, useFailNextHealthCheck, useNow } from "@/lib/store";
import { VAULT_ADDRESS } from "@/lib/vault";
import { AuthProvider, useAuth } from "./auth";
import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";
import { Icon } from "./ui";

const PAGES = [
  { href: "/", label: "Dashboard" },
  { href: "/trade", label: "Trade" },
  { href: "/gpu", label: "GPU" },
  { href: "/liquidity", label: "Liquidity" },
  { href: "/activity", label: "Activity" },
  { href: "/portfolio", label: "My GPUs" },
  { href: "/docs", label: "Docs" },
];

function useRentalsEndingSoon(): number {
  const state = useAppState();
  const now = useNow();
  const { session } = useAuth();
  if (!state || !session) return 0;
  return state.rentals.filter((rental) => rental.status === "running" && rental.endsAt !== null && rental.endsAt - now <= EXPIRY_ALERT_MINUTES * 60_000).length;
}

function NavLinks({ className, onNavigate }: { className: string; onNavigate?: () => void }) {
  const pathname = usePathname();
  const endingSoon = useRentalsEndingSoon();
  return PAGES.map(({ href, label }) => {
    const current = pathname === href;
    return (
      <Link key={href} href={href} onClick={onNavigate} aria-current={current ? "page" : undefined} className={`${className} ${current ? "border-coral text-white" : "border-transparent text-foam/85 hover:text-white"}`}>
        {label}
        {href === "/portfolio" && endingSoon > 0 && (
          <span className="ml-2 rounded-full bg-coral px-1.5 text-xs font-bold text-dark">
            {endingSoon}
            <span className="sr-only"> ending soon</span>
          </span>
        )}
      </Link>
    );
  });
}

function AccountButton() {
  const { session, openSignIn, openWallet, signOut } = useAuth();
  if (!session) {
    return (
      <>
        <button type="button" className="btn hidden shrink-0 border border-foam/50 whitespace-nowrap text-foam hover:bg-dark sm:inline-flex" onClick={openWallet}>
          Connect wallet
        </button>
        <button type="button" className="btn btn-primary shrink-0 whitespace-nowrap max-sm:px-3" onClick={openSignIn}>
          Sign in
        </button>
      </>
    );
  }
  return (
    <div className="flex items-center gap-3">
      <span className="hidden max-w-36 truncate text-sm text-foam xl:block" title={session.label}>
        {session.label}
      </span>
      <button type="button" className="btn shrink-0 border border-foam/50 whitespace-nowrap text-foam hover:bg-dark max-sm:px-3" onClick={() => void signOut()}>
        Sign out
      </button>
    </div>
  );
}

function Header() {
  const [open, setOpen] = useState(false);
  const { session, openWallet } = useAuth();
  return (
    <header className="sticky top-0 z-20 bg-deep text-foam dark:border-b dark:border-line">
      <div className="mx-auto flex min-h-16 max-w-6xl items-center gap-1 px-4 sm:gap-2 sm:px-6">
        <Link href="/" className="mr-auto flex min-h-11 min-w-0 flex-[0_1_9.25rem] items-center sm:flex-[0_0_9.25rem] lg:mr-4" aria-label={`${SITE.wordmark} home`}>
          <Logo className="h-auto w-full" />
        </Link>
        <nav className="mr-auto hidden items-center lg:flex" aria-label="Main">
          <NavLinks className="flex min-h-16 items-center border-b-4 border-t-4 border-t-transparent px-1.5 text-[15px] xl:px-2.5 font-semibold whitespace-nowrap" />
        </nav>
        <ThemeToggle />
        <AccountButton />
        <button type="button" className="grid size-11 shrink-0 place-items-center rounded-md hover:bg-dark lg:hidden" aria-expanded={open} aria-controls="mobile-menu" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen(!open)}>
          <Icon name={open ? "close" : "menu"} />
        </button>
      </div>
      {open && (
        <nav id="mobile-menu" className="border-t border-foam/20 px-4 py-2 lg:hidden" aria-label="Main">
          <NavLinks onNavigate={() => setOpen(false)} className="flex min-h-12 items-center border-l-4 pl-3 text-lg font-semibold" />
          {!session && (
            <button
              type="button"
              className="btn my-2 w-full border border-foam/50 text-foam hover:bg-dark sm:hidden"
              onClick={() => {
                setOpen(false);
                openWallet();
              }}
            >
              Connect wallet
            </button>
          )}
        </nav>
      )}
    </header>
  );
}

function DemoSwitch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-center gap-3">
      <input type="checkbox" className="size-5 shrink-0 accent-coral" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {label}
    </label>
  );
}

function Footer() {
  const failAction = useFailNextAction();
  const failCheck = useFailNextHealthCheck();
  const [reset, setReset] = useState(false);
  return (
    <footer className="mt-16 bg-deep text-foam dark:border-t dark:border-line">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-2">
        <div>
          <p className="text-lg font-bold">This is a prototype. No real money is involved.</p>
          <p className="mt-2 max-w-md text-foam/85">
            {VAULT_ADDRESS ? "Wallet trades use test money on the testnet. Everything else is sample data." : "Every price, operator and balance is sample data."} {SITE.name} is planned for Robinhood Chain and is being built on its testnet. It is an independent project and is not
            affiliated with Robinhood.
          </p>
        </div>
        <details className="self-start rounded-md border border-foam/40 px-4">
          <summary className="flex min-h-12 cursor-pointer items-center font-semibold">Prototype controls</summary>
          <div className="grid gap-1 pb-4">
            <p className="mb-1 text-foam/85">Use these to see what happens when something goes wrong.</p>
            <DemoSwitch label="Make the next action fail" checked={failAction} onChange={setFailNextAction} />
            <DemoSwitch label="Make the next GPU health check fail" checked={failCheck} onChange={setFailNextHealthCheck} />
            <button
              type="button"
              className="btn mt-2 border border-foam/50 hover:bg-dark"
              onClick={() => {
                resetSampleData();
                setReset(true);
              }}
            >
              Reset sample data
            </button>
            <p role="status" className="text-sm">{reset ? "Sample data was reset." : ""}</p>
          </div>
        </details>
      </div>
    </footer>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <a href="#main" className="sr-only z-30 bg-coral p-3 font-bold text-dark focus:not-sr-only focus:fixed">
        Skip to content
      </a>
      <div className="flex min-h-dvh flex-col">
        <p className="bg-dark px-4 py-1.5 text-center text-sm text-foam">Prototype with sample data. No real funds.</p>
        <Header />
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pt-10 sm:px-6 sm:pt-14">
          {children}
        </main>
        <Footer />
      </div>
    </AuthProvider>
  );
}

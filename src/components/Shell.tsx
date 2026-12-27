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
      <Link key={href} href={href} onClick={onNavigate} aria-current={current ? "page" : undefined} className={`flex min-h-11 items-center rounded-full font-medium transition-colors ${className} ${current ? "bg-blush text-blush-ink" : "text-muted hover:bg-sunken hover:text-ink"}`}>
        {label}
        {href === "/portfolio" && endingSoon > 0 && (
          <span className="ml-1.5 rounded-full bg-brand px-1.5 text-xs font-bold text-white">
            {endingSoon}
            <span className="sr-only"> ending soon</span>
          </span>
        )}
      </Link>
    );
  });
}

const Dot = () => <span className="size-2 shrink-0 rounded-full bg-petal" aria-hidden="true" />;

/** Who is signed in. A wallet also shows the network, because that is the only one it can use here. */
function AccountPill({ className }: { className: string }) {
  const { session } = useAuth();
  if (!session) return null;
  return (
    <span className={`min-h-11 min-w-0 items-center gap-2 rounded-full border border-line bg-surface px-3 text-sm font-medium ${className}`} title={session.label}>
      <Dot />
      <span className="truncate">{session.label}</span>
      {session.method === "wallet" && <span className="pill">Testnet</span>}
    </span>
  );
}

function AccountButton() {
  const { session, openSignIn, openWallet, signOut } = useAuth();
  if (!session) {
    return (
      <>
        <button type="button" className="btn shrink-0 px-3 text-sm whitespace-nowrap text-ink hover:bg-sunken max-sm:bg-blush max-sm:text-blush-ink" onClick={openSignIn}>
          Sign in
        </button>
        <button type="button" className="btn btn-dark hidden shrink-0 px-4 text-sm whitespace-nowrap sm:inline-flex" onClick={openWallet}>
          <Dot />
          Connect Wallet
        </button>
      </>
    );
  }
  return (
    <>
      <AccountPill className="hidden max-w-56 sm:flex lg:max-w-48 xl:max-w-56" />
      <button type="button" className="btn shrink-0 px-3 text-sm whitespace-nowrap text-ink hover:bg-sunken" onClick={() => void signOut()}>
        Sign out
      </button>
    </>
  );
}

function Header() {
  const [open, setOpen] = useState(false);
  const { session, openWallet } = useAuth();
  return (
    <header className="sticky top-3 z-20 px-3 sm:px-6">
      <div className="relative mx-auto max-w-6xl">
        <div className="flex min-h-15 items-center gap-1 rounded-full border border-line bg-bar py-1.5 pr-1.5 pl-4 shadow-float backdrop-blur-md sm:pl-5 lg:gap-0 xl:gap-1">
          <Link href="/" className="mr-auto flex min-h-11 min-w-0 flex-[0_1_7.5rem] items-center sm:flex-[0_0_7.5rem]" aria-label={`${SITE.wordmark} home`}>
            <Logo className="h-auto w-full" />
          </Link>
          <nav className="mr-auto hidden items-center lg:flex xl:gap-0.5" aria-label="Main">
            <NavLinks className="px-2.5 text-sm whitespace-nowrap xl:px-3.5 xl:text-[15px]" />
          </nav>
          <ThemeToggle />
          <AccountButton />
          <button type="button" className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-sunken lg:hidden" aria-expanded={open} aria-controls="mobile-menu" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen(!open)}>
            <Icon name={open ? "close" : "menu"} />
          </button>
        </div>
        {open && (
          <nav id="mobile-menu" className="absolute inset-x-0 top-full mt-2 max-h-[calc(100dvh-7rem)] overflow-y-auto rounded-3xl border border-line bg-surface p-3 shadow-lift lg:hidden" aria-label="Main">
            <NavLinks onNavigate={() => setOpen(false)} className="px-4 text-lg" />
            {session ? (
              <AccountPill className="mt-3 flex w-full sm:hidden" />
            ) : (
              <button
                type="button"
                className="btn btn-dark mt-3 w-full sm:hidden"
                onClick={() => {
                  setOpen(false);
                  openWallet();
                }}
              >
                <Dot />
                Connect Wallet
              </button>
            )}
          </nav>
        )}
      </div>
    </header>
  );
}

function DemoSwitch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-center gap-3">
      <input type="checkbox" className="size-5 shrink-0 accent-brand" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {label}
    </label>
  );
}

function Footer() {
  const failAction = useFailNextAction();
  const failCheck = useFailNextHealthCheck();
  const [reset, setReset] = useState(false);
  return (
    <footer className="mt-20 border-t border-line bg-raised">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-2">
        <div>
          <Logo className="h-10 w-auto" />
          <p className="mt-5 text-lg font-bold">This is a prototype. No real money is involved.</p>
          <p className="mt-2 max-w-md leading-relaxed text-muted">
            {VAULT_ADDRESS ? "Wallet trades use test money on the testnet. Everything else is sample data." : "Every price, operator and balance is sample data."} {SITE.name} is planned for Robinhood Chain and is being built on its testnet. It is an independent project and is not
            affiliated with Robinhood.
          </p>
        </div>
        <details className="panel self-start px-5">
          <summary className="flex min-h-12 cursor-pointer items-center font-semibold">Prototype controls</summary>
          <div className="grid gap-1 pb-5">
            <p className="mb-1 text-muted">Use these to see what happens when something goes wrong.</p>
            <DemoSwitch label="Make the next action fail" checked={failAction} onChange={setFailNextAction} />
            <DemoSwitch label="Make the next GPU health check fail" checked={failCheck} onChange={setFailNextHealthCheck} />
            <button
              type="button"
              className="btn btn-quiet mt-2"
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
      <a href="#main" className="sr-only z-30 rounded-full bg-brand p-3 font-bold text-white focus:not-sr-only focus:fixed">
        Skip to content
      </a>
      <div className="flex min-h-dvh flex-col">
        <p className="px-4 py-2 text-center text-sm text-muted">Prototype with sample data. No real funds.</p>
        <Header />
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pt-12 sm:px-6 sm:pt-16">
          {children}
        </main>
        <Footer />
      </div>
    </AuthProvider>
  );
}

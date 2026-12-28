"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { LEGAL_OPEN, LEGAL_PAGES } from "@/config/legal";
import { SITE } from "@/config/site";
import { ESCROW_ADDRESS, PROVIDERS, VAULT_ADDRESS, explorerAddress, robinhoodChain } from "@/config/network";
import { AuthProvider, shortAddress, useAuth } from "./auth";
import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";
import { ExternalLink, Icon } from "./ui";

const PAGES = [
  { href: "/", label: "Dashboard" },
  { href: "/trade", label: "Trade" },
  { href: "/gpu", label: "GPU" },
  { href: "/liquidity", label: "Reserves" },
  { href: "/activity", label: "Activity" },
  { href: "/portfolio", label: "My GPUs" },
  { href: "/docs", label: "Docs" },
];

function NavLinks({ className, onNavigate }: { className: string; onNavigate?: () => void }) {
  const pathname = usePathname();
  return PAGES.map(({ href, label }) => {
    const current = pathname === href;
    return (
      <Link key={href} href={href} onClick={onNavigate} aria-current={current ? "page" : undefined} className={`flex min-h-11 items-center rounded-full font-medium transition-colors ${className} ${current ? "bg-blush text-blush-ink" : "text-muted hover:bg-sunken hover:text-ink"}`}>
        {label}
      </Link>
    );
  });
}

const Dot = () => <span className="size-2 shrink-0 rounded-full bg-petal" aria-hidden="true" />;

/** The connected address and its network, which is the only one the app uses. */
function AccountPill({ className }: { className: string }) {
  const { address } = useAuth();
  if (!address) return null;
  return (
    <span className={`min-h-11 min-w-0 items-center gap-2 rounded-full border border-line bg-surface px-3 text-sm font-medium ${className}`} title={address}>
      <Dot />
      <span className="truncate">{shortAddress(address)}</span>
      <span className="pill whitespace-nowrap">{robinhoodChain.name}</span>
    </span>
  );
}

function AccountButton() {
  const { address, openWallet, signOut } = useAuth();
  if (!address) {
    return (
      <button type="button" className="btn btn-dark shrink-0 px-3 text-sm whitespace-nowrap sm:px-4" onClick={openWallet}>
        <Dot />
        <span>Connect<span className="max-sm:sr-only"> Wallet</span></span>
      </button>
    );
  }
  return (
    <>
      <AccountPill className="hidden sm:flex" />
      <button type="button" className="btn shrink-0 px-3 text-sm whitespace-nowrap text-ink hover:bg-sunken" onClick={() => void signOut()}>
        Disconnect
      </button>
    </>
  );
}

function Header() {
  const [open, setOpen] = useState(false);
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
            <AccountPill className="mt-3 flex w-full sm:hidden" />
          </nav>
        )}
      </div>
    </header>
  );
}

function Footer() {
  const contracts = [["Vault", VAULT_ADDRESS], ["Rental escrow", ESCROW_ADDRESS]] as const;
  return (
    <footer className="mt-20 border-t border-line bg-raised">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-2">
        <div>
          <Logo className="h-10 w-auto" />
          <p className="mt-5 text-lg font-bold">GPU credits and rentals on {robinhoodChain.name}.</p>
          <p className="mt-2 max-w-md leading-relaxed text-muted">
            Trades and payments use real USDG and cannot be undone. The contracts have not been audited, so only use what you can afford to lose. {SITE.name} is independent and is not affiliated with Robinhood.
          </p>
        </div>
        <ul className="grid content-start md:justify-items-end">
          {contracts.map(([name, address]) => address && <li key={name}><ExternalLink href={explorerAddress(address)} className="text-link inline-flex min-h-11 min-w-11 items-center md:justify-end">{name} contract</ExternalLink></li>)}
          {Object.values(PROVIDERS).map(({ name, site }) => <li key={name}><ExternalLink href={site} className="text-link inline-flex min-h-11 min-w-11 items-center md:justify-end">{name}</ExternalLink></li>)}
          {(LEGAL_OPEN ? LEGAL_PAGES : []).map(({ href, label }) => <li key={href}><Link href={href} className="text-link inline-flex min-h-11 min-w-11 items-center md:justify-end">{label}</Link></li>)}
        </ul>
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
        <div className="h-3" />
        <Header />
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pt-12 sm:px-6 sm:pt-16">
          {children}
        </main>
        <Footer />
      </div>
    </AuthProvider>
  );
}

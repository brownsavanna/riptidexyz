"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { PROVIDERS, type ProviderId } from "@/config/network";
import { CREDITS, CREDIT_SYMBOLS, type CreditSymbol } from "@/data/credits";
import type { ActionStatus } from "@/lib/store";

const ICONS = {
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "M6 6l12 12M18 6L6 18",
  sun: "M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M19 5l-1.4 1.4M6.4 17.6L5 19",
  moon: "M20 14.5A8.5 8.5 0 019.5 4 8.5 8.5 0 1020 14.5z",
  check: "M5 12.5l4.5 4.5L19 7.5",
  alert: "M12 8v5M12 16.5v.5M12 3l9.5 17h-19z",
  clock: "M12 7v5l3 2M12 3a9 9 0 100 18 9 9 0 000-18z",
  arrow: "M5 12h14M13 6l6 6-6 6",
};

export function Icon({ name, className = "size-5" }: { name: keyof typeof ICONS; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`${className} shrink-0`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

/** Marks numbers that are read from the network or a provider while the page is open. */
export function LiveTag({ children = "Live" }: { children?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-muted">
      <span className="size-1.5 rounded-full bg-good" aria-hidden="true" />
      {children}
    </span>
  );
}

export function ProviderBadge({ provider }: { provider: ProviderId }) {
  return <span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap ${provider === "texel" ? "bg-blush text-blush-ink" : "bg-sunken text-ink"}`}>{PROVIDERS[provider].name}</span>;
}

export function ExternalLink({ href, children, className = "underline" }: { href: string; children: ReactNode; className?: string }) {
  return <a href={href} target="_blank" rel="noreferrer" className={className}>{children}</a>;
}

export function PageTitle({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mb-10 max-w-3xl">
      <h1 className="text-4xl leading-[1.05] font-bold sm:text-5xl">{title}</h1>
      <p className="mt-4 text-lg leading-relaxed text-muted">{children}</p>
    </div>
  );
}

const TONES = {
  good: { style: "bg-good-soft text-good", icon: "check" },
  warn: { style: "bg-warn-soft text-warn", icon: "clock" },
  bad: { style: "bg-bad-soft text-bad", icon: "alert" },
} as const;

export function Notice({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  return (
    <div className={`flex items-start gap-3 rounded-2xl px-4 py-3 font-medium ${TONES[tone].style}`} role={tone === "bad" ? "alert" : "status"}>
      <Icon name={TONES[tone].icon} className="mt-0.5 size-5" />
      <div className="min-w-0 flex-1 break-words">{children}</div>
    </div>
  );
}

export function ActionNotice({ status }: { status: ActionStatus }) {
  if (status.kind === "success") return <Notice tone="good">{status.message}</Notice>;
  if (status.kind === "error") return <Notice tone="bad">{status.message}</Notice>;
  return null;
}

export function BusyLabel({ busy, working, children }: { busy: boolean; working: string; children: ReactNode }) {
  if (!busy) return children;
  return (
    <>
      <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />
      {working}
    </>
  );
}

export function PageLoading() {
  return (
    <div role="status" className="grid gap-4">
      <span className="sr-only">Loading</span>
      <div className="h-64 animate-pulse rounded-3xl bg-sunken" />
      <div className="h-40 animate-pulse rounded-2xl bg-sunken" />
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="px-5 py-12 text-center">
      <p className="text-lg font-bold">{title}</p>
      <div className="mx-auto mt-2 max-w-md text-muted">{children}</div>
    </div>
  );
}

export function Row({ label, children, strong }: { label: ReactNode; children: ReactNode; strong?: boolean }) {
  return (
    <div className={`flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 ${strong ? "text-lg font-bold" : ""}`}>
      <dt className={strong ? "" : "text-muted"}>{label}</dt>
      <dd className="text-right font-semibold">{children}</dd>
    </div>
  );
}

export interface Option<T extends string> {
  value: T;
  label: ReactNode;
}

export function Choices<T extends string>(props: { legend: string; hideLegend?: boolean; options: readonly Option<T>[]; value: T; onChange: (value: T) => void; className?: string }) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className={props.hideLegend ? "sr-only" : "mb-2 font-semibold"}>{props.legend}</legend>
      <div className={props.className ?? "grid grid-cols-2 gap-2"}>
        {props.options.map((option) => (
          <label key={option.value} className="choice">
            <input type="radio" className="sr-only" name={name} value={option.value} checked={props.value === option.value} onChange={() => props.onChange(option.value)} />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const CREDIT_OPTIONS = CREDIT_SYMBOLS.map((symbol) => ({
  value: symbol,
  label: (
    <span className="tile leading-tight">
      <span className="block">{symbol}</span>
      <span className="block text-sm font-medium">{CREDITS[symbol].gpu}</span>
    </span>
  ),
}));

export function CreditChoices({ legend, value, onChange }: { legend: string; value: CreditSymbol; onChange: (value: CreditSymbol) => void }) {
  return <Choices legend={legend} options={CREDIT_OPTIONS} value={value} onChange={onChange} className="grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-2" />;
}

export function Modal({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog ref={ref} aria-labelledby={titleId} onClose={onClose} className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-line bg-surface p-0 text-ink">
      {open && (
        <div className="p-5 sm:p-7">
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2 id={titleId} className="text-2xl font-bold">
              {title}
            </h2>
            <button type="button" className="btn btn-quiet -mt-1 size-11 !p-0" onClick={onClose} aria-label="Close">
              <Icon name="close" />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

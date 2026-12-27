"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { CREDITS } from "@/data/mockData";
import { CREDIT_SYMBOLS, type CreditSymbol } from "@/lib/types";
import { Icon } from "./ui";

/** All five credits at a glance. Pressing one chooses it in the trade form. */
export function TierGrid(props: { title: string; tag: ReactNode; selected: CreditSymbol; onSelect: (credit: CreditSymbol) => void; facts: (credit: CreditSymbol) => readonly (readonly [label: string, value: string])[] }) {
  return (
    <section aria-label={props.title}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">{props.title}</h2>
        {props.tag}
      </div>
      <div className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2">
        {CREDIT_SYMBOLS.map((symbol) => (
          <button key={symbol} type="button" aria-pressed={props.selected === symbol} className="bg-surface p-4 text-left transition-colors hover:bg-raised focus-visible:-outline-offset-3 aria-pressed:bg-sunken" onClick={() => props.onSelect(symbol)}>
            <span className="flex items-center gap-2">
              <span className={`size-2 rounded-full ${props.selected === symbol ? "bg-brand" : "bg-control"}`} aria-hidden="true" />
              <span className="font-bold">{symbol}</span>
              <span className="text-muted">{CREDITS[symbol].gpu}</span>
            </span>
            <span className="mt-3 grid grid-cols-2 gap-3">
              {props.facts(symbol).map(([label, value]) => (
                <span key={label}>
                  <span className="block text-sm text-muted">{label}</span>
                  <span className="block font-semibold">{value}</span>
                </span>
              ))}
            </span>
          </button>
        ))}
        <Link href="/gpu" className="flex min-h-14 items-center justify-between gap-3 bg-surface p-4 font-semibold hover:bg-raised focus-visible:-outline-offset-3">
          Compare GPU operators
          <Icon name="arrow" />
        </Link>
      </div>
    </section>
  );
}

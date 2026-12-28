import Link from "next/link";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { LEGAL, LEGAL_DRAFT, LEGAL_OPEN, LEGAL_PAGES, type LegalFacts } from "@/config/legal";
import { Notice, PageTitle } from "./ui";

/** A list of terms, each with its explanation. */
export function Facts({ rows }: { rows: readonly (readonly [string, ReactNode])[] }) {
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

export const Bullets = ({ items }: { items: readonly string[] }) => <ul className="grid list-disc gap-2 pl-5 marker:text-accent">{items.map((item) => <li key={item}>{item}</li>)}</ul>;

/** One of the owner's facts, or a clearly marked gap while the page is still a draft. */
export function Fact({ name, gap }: { name: keyof LegalFacts; gap: string }) {
  return LEGAL[name] ?? <mark className="rounded bg-warn-soft px-1 font-semibold text-warn">[{gap}]</mark>;
}

/** Links to the Terms and Privacy pages, each large enough to tap. */
export const LegalLinks = ({ onNavigate }: { onNavigate?: () => void }) => (
  <span className="flex flex-wrap gap-x-5">
    {LEGAL_PAGES.map(({ href, label }) => <Link key={href} href={href} onClick={onNavigate} className="inline-flex min-h-11 min-w-11 items-center font-semibold underline">{label}</Link>)}
  </span>
);

export type LegalSection = readonly [title: string, body: ReactNode];

/** The Terms or Privacy page. It does not exist on the public website until the owner's facts are filled in. */
export function LegalPage({ title, intro, sections }: { title: string; intro: ReactNode; sections: readonly LegalSection[] }) {
  if (!LEGAL_OPEN) notFound();
  return (
    <article className="max-w-3xl">
      <PageTitle title={title}>{intro}</PageTitle>
      {LEGAL_DRAFT && (
        <div className="mb-6">
          <Notice tone="warn">Draft for legal review. This page is not on the public website. Each marked gap still needs an answer.</Notice>
        </div>
      )}
      <LegalLinks />
      <p className="mt-2 mb-8 font-semibold">Effective from <Fact name="effective" gap="date" /></p>
      <div className="grid gap-8">
        {sections.map(([heading, body], index) => (
          <section key={heading} id={`section-${index + 1}`} className="scroll-mt-24 border-t border-line pt-6">
            <h2 className="mb-3 text-2xl font-bold">{index + 1}. {heading}</h2>
            <div className="grid gap-4 leading-relaxed">{body}</div>
          </section>
        ))}
      </div>
    </article>
  );
}

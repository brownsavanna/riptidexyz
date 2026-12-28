/**
 * The facts in the Terms and Privacy pages that only the owner can supply. The pages stay off the public website
 * (they answer 404, and nothing links to them) until every one of these is filled in.
 */
export interface LegalFacts {
  /** The full legal name of the person or company that runs the site. */
  operator: string | null;
  /** The operator's postal address. */
  address: string | null;
  /** The email address for support, privacy requests and legal notices. */
  email: string | null;
  /** The law that governs the Terms, such as "the laws of England and Wales". */
  law: string | null;
  /** Where disputes are decided, such as "the courts of England and Wales". */
  courts: string | null;
  /** The countries the site may not be used from, as they should read in a sentence. */
  excluded: string | null;
  /** The most the operator can owe one person, as it should read in a sentence. */
  liabilityCap: string | null;
  /** The date the approved pages take effect, such as "5 January 2027". Fill this in last. */
  effective: string | null;
}

export const LEGAL: LegalFacts = {
  operator: null,
  address: null,
  email: null,
  law: null,
  courts: null,
  excluded: null,
  liabilityCap: null,
  effective: null,
};

export const isComplete = (facts: LegalFacts) => Object.values(facts).every((value: string | null) => Boolean(value?.trim()));

/** True only while reviewing on your own computer. */
export const LEGAL_DRAFT = !isComplete(LEGAL) && process.env.NEXT_PUBLIC_LEGAL_DRAFT === "1";
export const LEGAL_OPEN = LEGAL_DRAFT || isComplete(LEGAL);

export const LEGAL_PAGES = [
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
] as const;

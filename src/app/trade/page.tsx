import type { Metadata } from "next";
import { TradeView } from "@/components/views/TradeView";
import { CREDIT_SYMBOLS } from "@/data/credits";

export const metadata: Metadata = { title: "Trade" };

/** Links such as /trade?credit=EDDY open the page with that credit chosen. */
export default async function Page({ searchParams }: { searchParams: Promise<{ credit?: string | string[] }> }) {
  const { credit } = await searchParams;
  const chosen = CREDIT_SYMBOLS.find((symbol) => symbol === credit) ?? "SURGE";
  return <TradeView key={chosen} initialCredit={chosen} />;
}

import type { Metadata } from "next";
import { GpuView } from "@/components/views/GpuView";
import { CREDIT_SYMBOLS } from "@/data/credits";

export const metadata: Metadata = { title: "Rent a GPU" };

/** Links such as /gpu?credit=EDDY open the page with that credit chosen, and `offer` picks one GPU. */
export default async function Page({ searchParams }: { searchParams: Promise<{ credit?: string | string[]; offer?: string | string[] }> }) {
  const { credit, offer } = await searchParams;
  const chosen = CREDIT_SYMBOLS.find((symbol) => symbol === credit) ?? "SURGE";
  const offerId = typeof offer === "string" ? offer : null;
  return <GpuView key={`${chosen}:${offerId}`} initialCredit={chosen} initialOffer={offerId} />;
}

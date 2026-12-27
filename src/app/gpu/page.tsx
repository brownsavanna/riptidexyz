import type { Metadata } from "next";
import { GpuView } from "@/components/views/GpuView";
import { CREDIT_SYMBOLS } from "@/lib/types";

export const metadata: Metadata = { title: "Redeem for GPU" };

/** Links such as /gpu?credit=EDDY open the page with that credit chosen. */
export default async function Page({ searchParams }: { searchParams: Promise<{ credit?: string | string[] }> }) {
  const { credit } = await searchParams;
  const chosen = CREDIT_SYMBOLS.find((symbol) => symbol === credit) ?? "SURGE";
  return <GpuView key={chosen} initialCredit={chosen} />;
}

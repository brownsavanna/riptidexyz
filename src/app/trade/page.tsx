import type { Metadata } from "next";
import { TradeView } from "@/components/views/TradeView";

export const metadata: Metadata = { title: "Trade" };

export default function Page() {
  return <TradeView />;
}

import type { Metadata } from "next";
import { LiquidityView } from "@/components/views/LiquidityView";

export const metadata: Metadata = { title: "Reserves" };

export default function Page() {
  return <LiquidityView />;
}

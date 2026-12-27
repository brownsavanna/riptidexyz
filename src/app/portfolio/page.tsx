import type { Metadata } from "next";
import { PortfolioView } from "@/components/views/PortfolioView";

export const metadata: Metadata = { title: "My GPUs" };

export default function Page() {
  return <PortfolioView />;
}

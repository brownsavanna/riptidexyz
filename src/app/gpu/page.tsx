import type { Metadata } from "next";
import { GpuView } from "@/components/views/GpuView";

export const metadata: Metadata = { title: "Rent a GPU" };

export default function Page() {
  return <GpuView />;
}

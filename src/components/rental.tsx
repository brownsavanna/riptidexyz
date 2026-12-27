import type { Rental, RentalStatus } from "@/lib/types";
import { usdg } from "@/lib/format";
import { Notice } from "./ui";

const STATUS: Record<RentalStatus, { label: string; style: string }> = {
  paid: { label: "Paid", style: "bg-sunken text-ink" },
  starting: { label: "Starting", style: "bg-warn-soft text-warn" },
  running: { label: "Running", style: "bg-good-soft text-good" },
  ended: { label: "Ended", style: "bg-sunken text-muted" },
  refunded: { label: "Refunded", style: "bg-bad-soft text-bad" },
};

export function RentalStatusBadge({ status }: { status: RentalStatus }) {
  return <span className={`rounded px-2 py-1 text-sm font-bold ${STATUS[status].style}`}>{STATUS[status].label}</span>;
}

/** One sentence about where a new rental is, updated as it moves along. */
export function RentalSteps({ rental }: { rental: Rental }) {
  if (rental.status === "running") return <Notice tone="good">Health check passed. Your GPU is running and your connection details are ready.</Notice>;
  if (rental.status === "refunded") {
    return <Notice tone="bad">The GPU did not pass its health check. We returned {usdg(rental.settlement?.buyer ?? 0)}, which includes the operator&apos;s deposit.</Notice>;
  }
  if (rental.reservedUntil !== null) return <Notice tone="good">Payment is in escrow and your GPU is held. Start it from My GPUs.</Notice>;
  return <Notice tone="warn">{rental.status === "paid" ? "Payment is in escrow. The operator is getting the GPU ready." : "Checking the GPU before we hand it over."}</Notice>;
}

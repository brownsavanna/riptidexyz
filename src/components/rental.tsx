import type { ReactNode } from "react";
import type { Rental, RentalStatus, Settlement } from "@/lib/types";
import { usdg } from "@/lib/format";
import { Notice } from "./ui";

const STATUS: Record<RentalStatus, { label: string; style: string }> = {
  paid: { label: "Paid", style: "bg-blush text-blush-ink" },
  starting: { label: "Starting", style: "bg-warn-soft text-warn" },
  running: { label: "Running", style: "bg-good-soft text-good" },
  ended: { label: "Ended", style: "bg-sunken text-muted" },
  refunded: { label: "Refunded", style: "bg-bad-soft text-bad" },
};

export function RentalStatusBadge({ status }: { status: RentalStatus }) {
  return <span className={`rounded-full px-3 py-1 text-sm font-semibold ${STATUS[status].style}`}>{STATUS[status].label}</span>;
}

/** What happened to a rental that is over. Only a failed GPU pays out the operator's deposit. */
function closedMessage(reason: Settlement["reason"] | undefined, amount: string): { tone: "good" | "warn" | "bad"; text: ReactNode } {
  switch (reason) {
    case "failed-health-check":
      return { tone: "bad", text: <>The GPU did not pass its health check. We returned {amount}, which includes the operator&apos;s deposit.</> };
    case "failed-while-running":
      return { tone: "bad", text: <>The GPU failed a health check while it was running. We returned {amount}, which includes the operator&apos;s deposit.</> };
    case "reservation-expired":
      return { tone: "warn", text: <>Your hold ran out before you started the GPU. We returned the rental price of {amount}. The operator kept the reservation fee.</> };
    case "reservation-cancelled":
      return { tone: "good", text: <>You cancelled this reservation. We returned the rental price of {amount}. The operator kept the reservation fee.</> };
    case "ended-early":
      return { tone: "good", text: <>You ended this rental early. We returned {amount} for the time you did not use.</> };
    case "completed":
      return { tone: "good", text: "This rental has finished. The operator has been paid." };
    case undefined:
      return { tone: "good", text: "This rental is over." };
  }
}

/** One sentence about where a new rental is, updated as it moves along. */
export function RentalSteps({ rental }: { rental: Rental }) {
  if (rental.status === "running") return <Notice tone="good">Health check passed. Your GPU is running and your connection details are ready.</Notice>;
  if (rental.status === "refunded" || rental.status === "ended") {
    const { tone, text } = closedMessage(rental.settlement?.reason, usdg(rental.settlement?.buyer ?? 0));
    return <Notice tone={tone}>{text}</Notice>;
  }
  if (rental.reservedUntil !== null) return <Notice tone="good">Payment is in escrow and your GPU is held. Start it from My GPUs.</Notice>;
  return <Notice tone="warn">{rental.status === "paid" ? "Payment is in escrow. The operator is getting the GPU ready." : "Checking the GPU before we hand it over."}</Notice>;
}

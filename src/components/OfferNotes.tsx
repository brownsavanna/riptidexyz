import type { OffersAnswer } from "@/lib/offers";
import { Notice } from "./ui";

/** Says so when a provider, or all of them, cannot be reached. */
export function OfferNotes({ data, failed }: { data: OffersAnswer | null; failed: boolean }) {
  if (!data) return failed ? <Notice tone="warn">Live GPU prices are not available right now. This page keeps trying.</Notice> : null;
  if (failed) return <Notice tone="warn">These prices could not be refreshed, so they may be out of date.</Notice>;
  return data.errors.length > 0 ? <div className="grid gap-2">{data.errors.map(({ provider, message }) => <Notice key={provider} tone="warn">{message}</Notice>)}</div> : null;
}

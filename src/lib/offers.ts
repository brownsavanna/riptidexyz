import type { ProviderId } from "@/config/network";
import type { CreditSymbol } from "@/data/credits";

/** One GPU from a live provider, in the shape /api/v1/gpu/offers returns. */
export interface GpuOffer {
  provider: ProviderId;
  id: string;
  sku: CreditSymbol;
  gpuModel: string;
  vramGb: number | null;
  pricePerHourUsd: number;
  /** True when it can be rented right now by paying USDG. */
  available: boolean;
  /** True when the provider lists it as in stock, even if it cannot be paid for from a wallet. */
  inStock: boolean;
  region: string | null;
  payTo: string;
}

export interface OffersAnswer {
  updatedAt: string;
  offers: GpuOffer[];
  errors: { provider: ProviderId; message: string }[];
}

/** The lowest hourly price among GPUs that can be rented now. */
export function cheapest(offers: readonly GpuOffer[], sku: CreditSymbol): GpuOffer | null {
  return offers.reduce<GpuOffer | null>((best, offer) => (offer.sku === sku && offer.available && (!best || offer.pricePerHourUsd < best.pricePerHourUsd) ? offer : best), null);
}

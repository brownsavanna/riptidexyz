import { PROVIDERS, type ProviderId } from "@/config/network";
import { CREDIT_SYMBOLS, creditForGpu, isCredit } from "@/data/credits";
import type { GpuOffer, OffersAnswer } from "@/lib/offers";
import { readTexelRequest } from "@/lib/payments";
import { problem, reply } from "./http";
import { callUpstream } from "./upstream";

const TTL_MS = 20_000;
const FAILED_TTL_MS = 5_000;
const PRICE_TTL_MS = 10 * 60_000;
const PAGE = 100;
const MAX_PAGES = 5;

type Json = Record<string, unknown>;
const rows = (value: unknown): Json[] => (Array.isArray(value) ? value.filter((row): row is Json => typeof row === "object" && row !== null) : []);
const positive = (value: unknown): number | null => {
  const number = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof number === "number" && Number.isFinite(number) && number > 0 ? number : null;
};

async function getJson(provider: ProviderId, path: string): Promise<Json> {
  const answer = await callUpstream(provider, path, { method: "GET", headers: new Headers() });
  const body: unknown = await answer.json().catch(() => null);
  if (!answer.ok || typeof body !== "object" || body === null) throw new Error(`${PROVIDERS[provider].name} is not showing its GPUs right now.`);
  return body as Json;
}

/** `usdgPerCredit` is what one Texel credit, worth 1 dollar of listed price, costs now. */
export function readTexelOffers(body: Json, usdgPerCredit: number): GpuOffer[] {
  if (!Array.isArray(body.data) || !Array.isArray(body.open)) throw new Error("Texel is not showing its GPUs right now.");
  const open = new Set(body.open.map(String));
  return rows(body.data).flatMap((row) => {
    const id = String(row.id ?? "");
    const sku = creditForGpu(id);
    const rate = positive(row.rateCreditsPerHour);
    if (!sku || !rate) return [];
    const inStock = open.has(id);
    return [{ provider: "texel" as const, id, sku, gpuModel: String(row.name ?? id), vramGb: positive(row.vramGb), pricePerHourUsd: Number((rate * usdgPerCredit).toFixed(6)), available: inStock, inStock, region: null, payTo: PROVIDERS.texel.payTo }];
  });
}

/** Offers with several GPUs are left out, because a rental here is always for one. */
export function readLatensOffers(data: unknown): GpuOffer[] {
  return rows(data).flatMap((row) => {
    const sku = creditForGpu(String(row.gpu_model ?? ""));
    const price = positive(row.price_per_gpu_usd) ?? positive(row.hourly_price_usd);
    if (!sku || !price || row.gpu_count !== 1 || typeof row.id !== "string") return [];
    const inStock = row.is_stale !== true && ["available", "high", "medium", "low"].includes(String(row.availability_status));
    // LATENS lists many clouds for comparison. Only these can be launched by paying from a wallet.
    const payable = row.vastCryptoRentable === true || row.directCryptoRentable === true;
    return [{ provider: "latens" as const, id: row.id, sku, gpuModel: String(row.gpu_model), vramGb: positive(row.vram_per_gpu_gb), pricePerHourUsd: price, available: inStock && payable, inStock, region: typeof row.region === "string" && row.region ? row.region : null, payTo: PROVIDERS.latens.payTo }];
  });
}

/** A public key nobody holds the private half of. It is only used to ask Texel for a price, never to rent. */
const PRICE_CHECK_KEY = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIPoGSMzLAMZHqOZrFi+1mmYnPRz6vPhBhg154wu+NVCd";
let texelPrice: { value: number; until: number } | null = null;

/** Texel lists prices in its credits, and a credit can cost less than a dollar. Its own payment request says how much. */
async function usdgPerTexelCredit(body: Json, now: number): Promise<number> {
  if (texelPrice && texelPrice.until > now) return texelPrice.value;
  const row = rows(body.data).find(({ rateCreditsPerHour }) => positive(rateCreditsPerHour));
  let value = 1;
  let until = now + 60_000;
  try {
    const answer = await callUpstream("texel", "instances", { method: "POST", headers: new Headers({ "content-type": "application/json" }), body: JSON.stringify({ gpu: row?.id, minutes: 60, sshKey: PRICE_CHECK_KEY }) });
    if (answer.status === 402) {
      const ratio = Number(readTexelRequest(answer.headers.get("payment-required")).amount) / 1e6 / positive(row?.rateCreditsPerHour)!;
      if (ratio > 0.05 && ratio <= 1.5) {
        value = Number(ratio.toFixed(4));
        until = now + PRICE_TTL_MS;
      }
    }
  } catch {
    // The listed price is shown until Texel answers. The exact price is always confirmed before anyone pays.
  }
  texelPrice = { value, until };
  return value;
}

const LOADERS: Record<ProviderId, (now: number) => Promise<GpuOffer[]>> = {
  texel: async (now) => {
    const body = await getJson("texel", "gpus");
    return readTexelOffers(body, await usdgPerTexelCredit(body, now));
  },
  latens: async () => {
    const offers = new Map<string, GpuOffer>();
    let offset = 0;
    for (let page = 0; page < MAX_PAGES; page++) {
      const body = await getJson("latens", `offers?limit=${PAGE}&offset=${offset}`);
      if (!Array.isArray(body.data)) throw new Error("LATENS is not showing its GPUs right now.");
      for (const offer of readLatensOffers(body.data)) offers.set(offer.id, offer);
      if (typeof body.next_offset !== "number" || body.next_offset <= offset) break;
      offset = body.next_offset;
    }
    return [...offers.values()];
  },
};

interface Loaded {
  offers: GpuOffer[];
  error: string | null;
  at: number;
}
const cache = new Map<ProviderId, { loading: Promise<Loaded>; until: number }>();

export function resetOffers() {
  cache.clear();
  texelPrice = null;
}

/** Everyone who asks within the same 20 seconds shares one request, which keeps us inside the providers' limits. */
function load(provider: ProviderId, now: number): Promise<Loaded> {
  const cached = cache.get(provider);
  if (cached && cached.until > now) return cached.loading;
  const entry = {
    until: now + TTL_MS,
    loading: LOADERS[provider](now).then(
      (offers) => ({ offers, error: null, at: now }),
      (error: unknown) => {
        entry.until = now + FAILED_TTL_MS;
        console.warn(`Could not load ${PROVIDERS[provider].name} offers:`, error instanceof Error ? error.message : "unknown error");
        return { offers: [], error: `${PROVIDERS[provider].name} is not showing its GPUs right now.`, at: now };
      },
    ),
  };
  cache.set(provider, entry);
  return entry.loading;
}

export const findOffer = async (provider: ProviderId, id: string, now: number) => (await load(provider, now)).offers.find((offer) => offer.id === id);

/** GET /api/v1/gpu/offers. A provider that is down is named in `errors`. Nothing is ever made up in its place. */
export async function listOffers(url: URL, now: number): Promise<Response> {
  const wanted = url.searchParams.get("provider") ?? "all";
  const sku = url.searchParams.get("sku");
  if (wanted !== "all" && wanted !== "texel" && wanted !== "latens") return problem("provider must be texel, latens or all.", 400);
  if (sku !== null && !isCredit(sku)) return problem(`sku must be one of ${CREDIT_SYMBOLS.join(", ")}.`, 400);
  const providers: ProviderId[] = wanted === "all" ? ["texel", "latens"] : [wanted];
  const loaded = await Promise.all(providers.map((provider) => load(provider, now)));
  const offers = loaded.flatMap((item) => item.offers).filter((offer) => !sku || offer.sku === sku).sort((a, b) => a.pricePerHourUsd - b.pricePerHourUsd || a.id.localeCompare(b.id));
  const errors = loaded.flatMap(({ error }, index) => (error ? [{ provider: providers[index]!, message: error }] : []));
  const answer: OffersAnswer = { updatedAt: new Date(Math.min(...loaded.map(({ at }) => at))).toISOString(), offers, errors };
  return reply(answer, errors.length === providers.length ? 502 : 200);
}

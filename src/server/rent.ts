import { createHash } from "node:crypto";
import { isAddress } from "viem";
import { PROVIDERS, type ProviderId } from "@/config/network";
import { identifyCaller } from "@/lib/agentAuth";
import { PaymentRequestError, readLatensRequest, readTexelRequest } from "@/lib/payments";
import { sshKeyProblem } from "@/lib/ssh";
import { problem, readJsonBody, reply } from "./http";
import { findOffer } from "./offers";
import { LATENS_TOKEN_HEADER, callUpstream } from "./upstream";

/**
 * POST /api/v1/gpu/rent, for AI agents. The first request answers 402 with the provider's own payment request. The
 * agent pays from its own wallet and sends the same request again with proof. This server never holds money or keys.
 *
 * Orders are kept in the memory of one running process, so set BACKEND_URL on serverless hosting.
 */
const MAX_ORDERS = 1_000;

interface Rental {
  provider: ProviderId;
  id: string;
  token: string | null;
}
interface Order {
  body: string;
  /** A fingerprint of the payment that was last sent on, until the provider clearly turns it down. */
  payment: string | null;
  done: { status: number; body: string } | null;
}
interface Store {
  orders: Map<string, Order>;
  inFlight: Map<string, Promise<unknown>>;
  rentals: Map<string, Rental>;
}
const shared = globalThis as typeof globalThis & { rentStore?: Store };
const store = () => (shared.rentStore ??= { orders: new Map(), inFlight: new Map(), rentals: new Map() });
export const resetRentals = () => void delete shared.rentStore;

const refuseCaller = () => problem("Send your API key as Authorization: Bearer <key>, or in an X-Agent-Key header.", 401, { "WWW-Authenticate": "Bearer" });
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const parse = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

function trim(map: Map<string, unknown>) {
  const oldest = map.keys().next().value;
  if (map.size > MAX_ORDERS && oldest !== undefined) map.delete(oldest);
}

interface Input {
  provider: ProviderId;
  offerId: string;
  minutes: number;
  sshPublicKey: string;
  maxUsd: number;
  wallet: string | null;
}

function readInput(body: string, headers: Headers): Input | string {
  const order = parse(body);
  if (!isObject(order)) return "The order is not valid JSON.";
  const { provider, offerId, minutes, sshPublicKey, maxUsd } = order;
  if (provider !== "texel" && provider !== "latens") return 'provider must be "texel" or "latens".';
  if (typeof offerId !== "string" || !/^[\w.:/-]{1,200}$/.test(offerId)) return "offerId must be an id from /api/v1/gpu/offers.";
  if (typeof minutes !== "number" || !Number.isInteger(minutes)) return "minutes must be a whole number.";
  if (provider === "texel" && (minutes < 10 || minutes > 1_440)) return "Texel rents from 10 to 1440 minutes.";
  if (provider === "latens" && (minutes < 60 || minutes > 10_080 || minutes % 60 !== 0)) return "LATENS rents whole hours, from 60 to 10080 minutes.";
  if (typeof maxUsd !== "number" || !(maxUsd > 0)) return "maxUsd must be the most you will pay, above zero.";
  const keyProblem = typeof sshPublicKey === "string" ? sshKeyProblem(sshPublicKey) : "sshPublicKey is missing.";
  if (keyProblem) return keyProblem;
  const wallet = headers.get("x-latens-wallet");
  if (provider === "latens" && !(wallet && isAddress(wallet, { strict: false }))) return "Send the paying wallet's address in an X-Latens-Wallet header.";
  return { provider, offerId, minutes, maxUsd, sshPublicKey: (sshPublicKey as string).trim(), wallet };
}

/** Finds the rental's own id and, for LATENS, the token that opens it. */
export function readRental(provider: ProviderId, body: unknown): Rental | null {
  if (!isObject(body)) return null;
  const places = [body, body.rental, body.instance, body.lease, body.data].filter(isObject);
  const text = (...keys: string[]) => places.flatMap((place) => keys.map((key) => place[key])).find((value): value is string => typeof value === "string" && value !== "");
  const id = provider === "latens" ? text("rentalId", "rental_id", "id") : text("id", "instanceId");
  return id && /^[\w-]{1,200}$/.test(id) ? { provider, id, token: text("rentalAccessToken", "rental_access_token") ?? null } : null;
}

export async function rentGpu(request: Request, now: number): Promise<Response> {
  const caller = identifyCaller(request.headers);
  if (!caller) return refuseCaller();
  const key = request.headers.get("idempotency-key")?.trim();
  if (!key || key.length > 100) return problem("Send an Idempotency-Key header of up to 100 characters. It stops a repeated request from paying twice.", 400);

  // The place in line is taken before the first await, so two identical requests at once cannot both be sent on.
  const { inFlight } = store();
  const slot = `${caller}:${key}`;
  const ahead = inFlight.get(slot);
  const reading = readJsonBody(request);
  const turn = (async () => {
    const [body] = await Promise.all([reading, ahead?.catch(() => undefined)]);
    return body instanceof Response ? body : placeOrder(body, slot, caller, request.headers, now);
  })();
  inFlight.set(slot, turn);
  try {
    return await turn;
  } finally {
    if (inFlight.get(slot) === turn) inFlight.delete(slot);
  }
}

async function placeOrder(body: string, slot: string, caller: string, headers: Headers, now: number): Promise<Response> {
  const { orders, rentals } = store();
  const order = orders.get(slot) ?? { body, payment: null, done: null };
  if (order.body !== body) return problem("That Idempotency-Key was already used for a different order.", 409);
  if (order.done) return new Response(order.done.body, { status: order.done.status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "Idempotent-Replay": "true" } });

  const input = readInput(body, headers);
  if (typeof input === "string") return problem(input, 400);
  const { provider } = input;
  const { name } = PROVIDERS[provider];
  const proof = provider === "texel" ? (headers.get("payment-signature") ?? headers.get("x-payment")) : headers.get("x-payment");
  const payment = proof ? createHash("sha256").update(proof).digest("hex") : null;
  if (payment && order.payment && order.payment !== payment) {
    return problem(`An earlier payment for this order was sent to ${name} and never got a clear answer. Check that payment before you make another one. To retry it, send exactly the same payment again.`, 409);
  }

  const sent = new Headers({ "content-type": "application/json" });
  for (const header of ["payment-signature", "x-payment", "x-latens-wallet"]) {
    const value = headers.get(header);
    if (value) sent.set(header, value);
  }
  let details: object = { gpu: input.offerId, minutes: input.minutes, sshKey: input.sshPublicKey };
  if (provider === "latens") {
    const offer = await findOffer("latens", input.offerId, now);
    if (!offer && !payment) return problem("That offer is no longer listed. Choose another from /api/v1/gpu/offers.", 404);
    details = { walletAddress: input.wallet, offerId: input.offerId, ...(offer && { gpuModel: offer.gpuModel }), gpuCount: 1, durationHours: input.minutes / 60, paymentAsset: "USDG", maxSpendUsd: input.maxUsd, sshPublicKey: input.sshPublicKey };
  }

  orders.set(slot, { ...order, payment: payment ?? order.payment });
  trim(orders);
  const answer = await callUpstream(provider, provider === "texel" ? "instances" : "execute", { method: "POST", headers: sent, body: JSON.stringify(details) });
  const text = await answer.text();

  if (answer.status === 402) {
    // A second request from LATENS can just mean it has not seen the payment yet, so it never clears the first one.
    if (payment && provider === "texel") orders.set(slot, { ...order, payment: null });
    try {
      const { amount } = provider === "texel" ? readTexelRequest(answer.headers.get("payment-required")) : readLatensRequest(parse(text));
      if (Number(amount) / 1e6 > input.maxUsd) return problem(`${name} asks for ${Number(amount) / 1e6} USDG, which is more than your maxUsd of ${input.maxUsd}.`, 422);
    } catch (error) {
      if (error instanceof PaymentRequestError) return problem(error.message, 502);
      throw error;
    }
    return new Response(text, { status: 402, headers: answer.headers });
  }
  // Texel only takes the money once the GPU has started, so a refusal means nothing was charged. A LATENS payment is
  // already on the network by now, so its fingerprint is kept and only the same payment can be tried again.
  if (!answer.ok && payment && provider === "texel" && (answer.status < 500 || answer.status === 503)) orders.set(slot, { ...order, payment: null });
  if (!answer.ok) return new Response(text, { status: answer.status, headers: answer.headers });

  const rental = readRental(provider, parse(text));
  if (rental) {
    rentals.set(`${caller}:${rental.id}`, rental);
    trim(rentals);
  }
  const done = JSON.stringify({ provider, id: rental?.id ?? null, rental: parse(text) });
  orders.set(slot, { body, payment, done: { status: 201, body: done } });
  return new Response(done, { status: 201, headers: answer.headers });
}

/** Someone else's rental looks exactly like one that does not exist. */
async function withRental(id: string, headers: Headers, use: (rental: Rental) => Promise<Response>): Promise<Response> {
  const caller = identifyCaller(headers);
  if (!caller) return refuseCaller();
  const rental = store().rentals.get(`${caller}:${id}`);
  if (!rental) return problem("That rental could not be found.", 404);
  const answer = await use(rental);
  return answer.ok ? reply({ provider: rental.provider, id, rental: await answer.json().catch(() => null) }) : answer;
}

export const getRental = (id: string, headers: Headers) =>
  withRental(id, headers, ({ provider, token }) =>
    callUpstream(provider, `${provider === "texel" ? "instances" : "rentals"}/${id}`, { method: "GET", headers: new Headers(token ? { [LATENS_TOKEN_HEADER]: token } : {}) }),
  );

export const endRental = (id: string, headers: Headers) =>
  withRental(id, headers, async ({ provider }) =>
    provider === "texel"
      ? callUpstream("texel", `instances/${id}/terminate`, { method: "POST", headers: new Headers({ "content-type": "application/json" }), body: "{}" })
      : problem("A LATENS rental ends by itself when its paid time runs out.", 409),
  );

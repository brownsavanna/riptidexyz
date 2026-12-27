import { CREDITS, OPERATORS, SAMPLE_ACCESS, createSampleState } from "@/data/mockData";
import { identifyCaller } from "./agentAuth";
import { FlowError, launch, priceRental, requestFailureRefund, startReservation, tick } from "./engine";
import { CREDIT_SYMBOLS, type AppState, type CreditSymbol, type Rental } from "./types";

/**
 * Sample agent API. It uses the same rules as the pages, with its own sample account held in memory. Each caller can
 * only see and change its own rentals. A real version needs a database, rate limits and real payment.
 *
 * The memory belongs to one running process. On serverless hosting each instance has its own, so a rental made on one
 * can be missing on the next. Set BACKEND_URL to send these requests to the standalone backend instead.
 */
const MAX_RENTALS = 500;
const MAX_BODY_BYTES = 10_000;

interface Store {
  state: AppState;
  /** Finished orders, by caller and Idempotency-Key. */
  orders: Map<string, { body: string; id: string }>;
  /** Orders still being handled, by caller and Idempotency-Key. */
  inFlight: Map<string, Promise<unknown>>;
  /** Which caller made each rental. */
  owners: Map<string, string>;
}

const shared = globalThis as typeof globalThis & { agentStore?: Store };

function getStore(now: number): Store {
  shared.agentStore ??= { state: { ...createSampleState(now), rentals: [] }, orders: new Map(), inFlight: new Map(), owners: new Map() };
  shared.agentStore.state = tick(shared.agentStore.state, now);
  return shared.agentStore;
}

export function resetAgentStore() {
  delete shared.agentStore;
}

const json = (body: object, status = 200) => Response.json({ sampleData: true, ...body }, { status, headers: { "Cache-Control": "no-store" } });
const problem = (message: string, status: number) => json({ error: message }, status);
const byteLength = (text: string) => new TextEncoder().encode(text).length;

function refuseCaller(): Response {
  const response = problem("Send a valid API key as Authorization: Bearer <key>, or in an X-Agent-Key header.", 401);
  response.headers.set("WWW-Authenticate", "Bearer");
  return response;
}

/** Someone else's rental looks exactly like one that does not exist. */
const findOwned = (store: Store, id: string, caller: string) => (store.owners.get(id) === caller ? store.state.rentals.find((rental) => rental.id === id) : undefined);

function findCredit(gpu: unknown): CreditSymbol | undefined {
  return CREDIT_SYMBOLS.find((symbol) => CREDITS[symbol].gpu === gpu || symbol === gpu);
}

function describe(rental: Rental) {
  const running = rental.status === "running" && rental.failedAt === null;
  return {
    id: rental.id,
    status: rental.status,
    gpu: CREDITS[rental.credit].gpu,
    hours: rental.hours,
    operatorId: rental.operatorId,
    totalUsdg: Number((rental.rentalPrice + rental.reservationFee).toFixed(6)),
    creditsSpent: rental.creditsSpent,
    operatorDepositUsdg: rental.deposit,
    reservedUntil: rental.reservedUntil === null ? null : new Date(rental.reservedUntil).toISOString(),
    endsAt: rental.endsAt === null ? null : new Date(rental.endsAt).toISOString(),
    connection: !running ? null : rental.access === "ssh" ? `ssh ${SAMPLE_ACCESS.sshUser}@${SAMPLE_ACCESS.sshHost} -p ${SAMPLE_ACCESS.sshPort}` : SAMPLE_ACCESS.jupyterUrl,
    refund: rental.settlement && rental.settlement.buyer > 0 ? { usdg: rental.settlement.buyer, reason: rental.settlement.reason } : null,
  };
}

export function listOffers(url: URL, now: number): Response {
  const credit = findCredit(url.searchParams.get("gpu"));
  const hours = Number(url.searchParams.get("hours") ?? "1");
  if (!credit) return problem(`Choose a gpu: ${CREDIT_SYMBOLS.map((symbol) => CREDITS[symbol].gpu).join(", ")}.`, 400);
  if (!Number.isInteger(hours) || hours < 1 || hours > 168) return problem("hours must be a whole number from 1 to 168.", 400);
  const { state } = getStore(now);
  const offers = OPERATORS.flatMap((operator) => {
    const price = priceRental(state.vaults[credit], operator, credit, hours);
    return price
      ? [{ operatorId: operator.id, region: operator.region, uptimePct: operator.uptimePct, startMinutes: operator.startMinutes, pricePerHourUsdg: price.pricePerHour, totalUsdg: price.total, totalCredits: price.creditsNeeded, operatorDepositUsdg: price.deposit }]
      : [];
  }).sort((a, b) => a.totalUsdg - b.totalUsdg);
  return json({ gpu: CREDITS[credit].gpu, credit, hours, offers });
}

export async function createRental(request: Request, now: number): Promise<Response> {
  const caller = identifyCaller(request.headers);
  if (!caller) return refuseCaller();
  const key = request.headers.get("idempotency-key")?.trim();
  if (!key || key.length > 100) return problem("Send an Idempotency-Key header of up to 100 characters. It stops a repeated request from paying twice.", 400);
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return problem("Send the order as application/json.", 415);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return problem("That order is too large.", 413);

  // The place in line is taken before the first await, so two identical requests at once can only make one rental.
  const { inFlight } = getStore(now);
  const slot = `${caller}:${key}`;
  const ahead = inFlight.get(slot);
  const reading = request.text();
  const turn = (async () => {
    const [body] = await Promise.all([reading, ahead?.catch(() => undefined)]);
    return placeOrder(body, slot, caller, now);
  })();
  inFlight.set(slot, turn);
  try {
    return await turn;
  } finally {
    if (inFlight.get(slot) === turn) inFlight.delete(slot);
  }
}

function placeOrder(body: string, slot: string, caller: string, now: number): Response {
  if (byteLength(body) > MAX_BODY_BYTES) return problem("That order is too large.", 413);

  let order: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("not an object");
    order = parsed as Record<string, unknown>;
  } catch {
    return problem("The order is not valid JSON.", 400);
  }

  const store = getStore(now);
  const earlier = store.orders.get(slot);
  if (earlier) {
    if (earlier.body !== body) return problem("That Idempotency-Key was already used for a different order.", 409);
    const rental = findOwned(store, earlier.id, caller);
    return rental ? json(describe(rental)) : problem("That order is no longer available.", 410);
  }

  const credit = findCredit(order.gpu);
  const { payWith, access = "jupyter", start = "now", maxPayment, simulateFailure = false } = order;
  if (!credit) return problem("gpu is not one we offer.", 400);
  if (payWith !== "credits" && payWith !== "usdg") return problem('payWith must be "credits" or "usdg".', 400);
  if (access !== "jupyter" && access !== "ssh") return problem('access must be "jupyter" or "ssh".', 400);
  if (start !== "now" && start !== "later") return problem('start must be "now" or "later".', 400);
  if (typeof maxPayment !== "number" || !(maxPayment > 0)) return problem("maxPayment must be a number above zero.", 400);
  if (typeof simulateFailure !== "boolean") return problem("simulateFailure must be true or false.", 400);

  try {
    // Every order starts from the same sample balances and Vaults, so earlier orders cannot use up another agent's test
    // money or move the prices.
    const { balances, vaults } = createSampleState(now);
    const funded = { ...store.state, balances, vaults };
    const { state, rental } = launch(
      funded,
      {
        id: `R-${crypto.randomUUID()}`,
        credit,
        payWith,
        access,
        start,
        maxPayment,
        operatorId: String(order.operatorId ?? ""),
        hours: typeof order.hours === "number" ? order.hours : 0,
        sshKey: typeof order.sshPublicKey === "string" ? order.sshPublicKey : "",
        healthy: !simulateFailure,
      },
      now,
    );
    for (const dropped of state.rentals.slice(MAX_RENTALS)) store.owners.delete(dropped.id);
    store.state = { ...state, vaults, rentals: state.rentals.slice(0, MAX_RENTALS) };
    store.owners.set(rental.id, caller);
    store.orders.set(slot, { body, id: rental.id });
    const oldest = store.orders.keys().next().value;
    if (store.orders.size > MAX_RENTALS && oldest !== undefined) store.orders.delete(oldest);
    return json(describe(rental), 201);
  } catch (error) {
    if (error instanceof FlowError) return problem(error.message, 422);
    throw error;
  }
}

export function getRental(id: string, now: number, headers = new Headers()): Response {
  const caller = identifyCaller(headers);
  if (!caller) return refuseCaller();
  const rental = findOwned(getStore(now), id, caller);
  return rental ? json(describe(rental)) : problem("That rental could not be found.", 404);
}

export function changeRental(id: string, action: string, now: number, headers = new Headers()): Response {
  const caller = identifyCaller(headers);
  if (!caller) return refuseCaller();
  const change = action === "start" ? startReservation : action === "refund" ? requestFailureRefund : null;
  if (!change) return problem("That action does not exist.", 404);
  const store = getStore(now);
  const rental = findOwned(store, id, caller);
  if (!rental) return problem("That rental could not be found.", 404);
  // A failure may already have been refunded automatically, so asking again is not an error.
  if (action === "refund" && rental.status === "refunded") return json(describe(rental));
  try {
    store.state = change(store.state, id, now);
    return getRental(id, now, headers);
  } catch (error) {
    if (error instanceof FlowError) return problem(error.message, 409);
    throw error;
  }
}

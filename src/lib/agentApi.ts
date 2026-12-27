import { CREDITS, OPERATORS, SAMPLE_ACCESS, createSampleState } from "@/data/mockData";
import { FlowError, launch, priceRental, requestFailureRefund, startReservation, tick } from "./engine";
import { CREDIT_SYMBOLS, type AppState, type CreditSymbol, type Rental } from "./types";

/**
 * Sample agent API. It uses the same rules as the pages, with its own sample account held in memory. A real version
 * needs a database, agent sign-in, rate limits and real payment.
 */
const MAX_RENTALS = 500;
const MAX_BODY_BYTES = 10_000;

interface Store {
  state: AppState;
  orders: Map<string, { body: string; id: string }>;
}

const shared = globalThis as typeof globalThis & { riptideAgentStore?: Store };

function getStore(now: number): Store {
  shared.riptideAgentStore ??= { state: { ...createSampleState(now), rentals: [] }, orders: new Map() };
  shared.riptideAgentStore.state = tick(shared.riptideAgentStore.state, now);
  return shared.riptideAgentStore;
}

export function resetAgentStore() {
  delete shared.riptideAgentStore;
}

const json = (body: object, status = 200) => Response.json({ sampleData: true, ...body }, { status, headers: { "Cache-Control": "no-store" } });
const problem = (message: string, status: number) => json({ error: message }, status);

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
  const key = request.headers.get("idempotency-key")?.trim();
  if (!key || key.length > 100) return problem("Send an Idempotency-Key header of up to 100 characters. It stops a repeated request from paying twice.", 400);
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return problem("Send the order as application/json.", 415);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return problem("That order is too large.", 413);
  const body = await request.text();
  if (body.length > MAX_BODY_BYTES) return problem("That order is too large.", 413);

  let order: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("not an object");
    order = parsed as Record<string, unknown>;
  } catch {
    return problem("The order is not valid JSON.", 400);
  }

  const store = getStore(now);
  const earlier = store.orders.get(key);
  if (earlier) {
    if (earlier.body !== body) return problem("That Idempotency-Key was already used for a different order.", 409);
    const rental = store.state.rentals.find(({ id }) => id === earlier.id);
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
    // Every order starts with the full sample balance, so one agent cannot use up another's test money.
    const funded = { ...store.state, balances: createSampleState(now).balances };
    const { state, rental } = launch(
      funded,
      {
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
    store.state = { ...state, rentals: state.rentals.slice(0, MAX_RENTALS) };
    store.orders.set(key, { body, id: rental.id });
    const oldest = store.orders.keys().next().value;
    if (store.orders.size > MAX_RENTALS && oldest !== undefined) store.orders.delete(oldest);
    return json(describe(rental), 201);
  } catch (error) {
    if (error instanceof FlowError) return problem(error.message, 422);
    throw error;
  }
}

export function getRental(id: string, now: number): Response {
  const rental = getStore(now).state.rentals.find((item) => item.id === id);
  return rental ? json(describe(rental)) : problem("That rental could not be found.", 404);
}

export function changeRental(id: string, action: string, now: number): Response {
  const change = action === "start" ? startReservation : action === "refund" ? requestFailureRefund : null;
  if (!change) return problem("That action does not exist.", 404);
  const store = getStore(now);
  const rental = store.state.rentals.find((item) => item.id === id);
  if (!rental) return problem("That rental could not be found.", 404);
  // A failure may already have been refunded automatically, so asking again is not an error.
  if (action === "refund" && rental.status === "refunded") return json(describe(rental));
  try {
    store.state = change(store.state, id, now);
    return getRental(id, now);
  } catch (error) {
    if (error instanceof FlowError) return problem(error.message, 409);
    throw error;
  }
}

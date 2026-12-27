import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_TIMING } from "@/data/mockData";
import { DEMO_CALLER, identifyCaller } from "@/lib/agentAuth";
import { createRental, listOffers, resetAgentStore } from "@/lib/agentApi";
import { backendWarning } from "@/lib/backendWarning";
import { FORWARDED_HEADERS, handle } from "@/server/app";

const NOW = 1_800_000_000_000;
const order = { gpu: "H100", hours: 4, operatorId: "sample-operator-c", payWith: "credits", maxPayment: 4 };
type Extra = Record<string, string>;
const bearer = (key: string): Extra => ({ Authorization: `Bearer ${key}` });
const post = (body: unknown, headers: Extra = {}, key = "order-1") =>
  new Request("http://localhost/api/v1/rentals", { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": key, ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
const rent = async (headers: Extra = {}, key = "order-1", body: unknown = order) => {
  const response = await createRental(post(body, headers, key), NOW);
  return { status: response.status, body: await response.json() };
};
const visit = async (path: string, method: string, headers: Extra = {}, now = NOW) => (await handle(new Request(`http://localhost/api/v1/rentals/${path}`, { method, headers }), now)).status;

beforeEach(resetAgentStore);
afterEach(() => vi.unstubAllEnvs());

describe("who is calling", () => {
  it("shares one demo caller only while no keys are set", () => {
    expect(identifyCaller(new Headers(), "")).toBe(DEMO_CALLER);
    expect(identifyCaller(new Headers(), "alpha")).toBeNull();
    expect(identifyCaller(new Headers(), " , ")).toBeNull();
  });
  it("accepts the same key in either header and never keeps the key itself", () => {
    const caller = identifyCaller(new Headers(bearer("alpha")), "alpha, beta");
    expect(caller).toBe(identifyCaller(new Headers({ "X-Agent-Key": "alpha" }), "alpha, beta"));
    expect(caller).not.toBe(identifyCaller(new Headers(bearer("beta")), "alpha, beta"));
    expect(caller).not.toContain("alpha");
  });
  it("refuses unknown, partial and oversized keys", () => {
    for (const key of ["gamma", "alph", "alpha,beta", "ALPHA"]) expect(identifyCaller(new Headers({ "X-Agent-Key": key }), "alpha,beta")).toBeNull();
    expect(identifyCaller(new Headers({ "X-Agent-Key": "x".repeat(201) }), "")).toBeNull();
  });
  it("answers 401 on every rental address without a valid key", async () => {
    vi.stubEnv("AGENT_API_KEYS", "alpha");
    const { body } = await rent(bearer("alpha"));
    const refused = await createRental(post(order, bearer("wrong")), NOW);
    expect(refused.status).toBe(401);
    expect(refused.headers.get("www-authenticate")).toBe("Bearer");
    for (const headers of [{}, bearer("wrong")]) {
      expect(await visit(body.id, "GET", headers)).toBe(401);
      expect(await visit(`${body.id}/start`, "POST", headers)).toBe(401);
      expect(await visit(`${body.id}/refund`, "POST", headers)).toBe(401);
    }
    expect(await visit(body.id, "GET", bearer("alpha"))).toBe(200);
  });
  it("lets the standalone backend pass the key headers on", () => {
    expect(FORWARDED_HEADERS).toEqual(expect.arrayContaining(["authorization", "x-agent-key", "idempotency-key", "content-type"]));
  });
});

describe("keeping callers apart", () => {
  it("hides another caller's rental and refuses to change it", async () => {
    const { body } = await rent(bearer("alpha"), "k", { ...order, start: "later" });
    for (const headers of [{}, bearer("beta")]) {
      expect(await visit(body.id, "GET", headers)).toBe(404);
      expect(await visit(`${body.id}/start`, "POST", headers)).toBe(404);
      expect(await visit(`${body.id}/refund`, "POST", headers)).toBe(404);
    }
    expect(await visit(`${body.id}/start`, "POST", bearer("alpha"))).toBe(200);
  });
  it("lets two callers use the same Idempotency-Key", async () => {
    const [ana, ben] = [await rent(bearer("alpha")), await rent(bearer("beta"), "order-1", { ...order, hours: 2 })];
    expect([ana.status, ben.status]).toEqual([201, 201]);
    expect(ana.body.id).not.toBe(ben.body.id);
  });
  it("gives rentals IDs that cannot be guessed", async () => {
    const ids = await Promise.all(["a", "b", "c"].map(async (key) => (await rent({}, key)).body.id));
    for (const id of ids) expect(id).toMatch(/^R-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    expect(new Set(ids).size).toBe(3);
  });
});

describe("requests at the same time", () => {
  /** A request whose body arrives only when told to. */
  const slow = (body: unknown) => {
    let arrive!: () => void;
    const request = post(body);
    const waiting = new Promise<void>((resolve) => (arrive = resolve));
    request.text = async () => (await waiting, JSON.stringify(body));
    return { request, arrive };
  };
  it("makes one rental from two identical requests, whichever body arrives first", async () => {
    const [first, second] = [slow(order), slow(order)];
    const answers = [createRental(first.request, NOW), createRental(second.request, NOW)];
    second.arrive();
    await new Promise((resolve) => setTimeout(resolve, 5));
    first.arrive();
    const responses = await Promise.all(answers);
    expect(responses.map(({ status }) => status)).toEqual([201, 200]);
    const [a, b] = await Promise.all(responses.map((response) => response.json()));
    expect(a.id).toBe(b.id);
  });
  it("refuses a different order that reuses the key at the same time", async () => {
    const answers = await Promise.all([rent(), rent({}, "order-1", { ...order, hours: 5 }), rent()]);
    expect(answers.map(({ status }) => status)).toEqual([201, 409, 200]);
  });
  it("lets the next request through when the first one breaks off", async () => {
    const broken = post(order);
    broken.text = () => Promise.reject(new Error("aborted"));
    const failed = expect(createRental(broken, NOW)).rejects.toThrow("aborted");
    const next = await rent();
    await failed;
    expect(next.status).toBe(201);
  });
});

it("keeps prices the same after many orders paid with credits", async () => {
  const offers = async () => (await listOffers(new URL("http://localhost/?gpu=H100&hours=168"), NOW).json()).offers;
  const before = await offers();
  const spent = new Set<number>();
  for (let i = 0; i < 60; i++) spent.add((await rent({}, `order-${i}`, { ...order, hours: 40, maxPayment: 1_000 })).body.creditsSpent);
  expect(spent.size).toBe(1);
  expect([...spent][0]).toBeGreaterThan(0);
  expect(await offers()).toEqual(before);
  expect(await visit("R-1005", "GET", {}, NOW + DEMO_TIMING.paidMs)).toBe(404);
});

it("measures the size of an order in bytes, not characters", async () => {
  const padded = (character: string, count: number) => JSON.stringify({ ...order, note: character.repeat(count) });
  expect((await rent({}, "small", padded("a", 6_000))).status).toBe(201);
  const wide = padded("é", 6_000);
  expect(wide.length).toBeLessThan(10_000);
  expect((await rent({}, "wide", wide)).status).toBe(413);
});

it("warns when a production website keeps agent rentals in its own memory", () => {
  expect(backendWarning({ NODE_ENV: "production" })).toMatch(/BACKEND_URL/);
  expect(backendWarning({ NODE_ENV: "production", BACKEND_URL: " " })).toMatch(/Railway/);
  expect(backendWarning({ NODE_ENV: "production", BACKEND_URL: "https://backend.example" })).toBeNull();
  expect(backendWarning({ NODE_ENV: "development" })).toBeNull();
});

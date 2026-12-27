import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handle, isReadHeader } from "@/server/app";
import { resetOffers } from "@/server/offers";
import { resetRentals } from "@/server/rent";
import { hasTraversal, isSafePath } from "@/server/upstream";
import { LATENS, LATENS_OFFERS, SSH_KEY, TEXEL, TEXEL_GPUS, WALLET, base64, latensChallenge, texelChallenge } from "./fixtures";

const NOW = 1_800_000_000_000;
const SITE = "https://riptyde.test";
type Sent = { url: string; method: string; headers: Headers; body: string };
let sent: Sent[];
let respond: (request: Sent) => Response | Promise<Response>;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(body, { status, headers });
const call = (path: string, init: RequestInit = {}, target?: string) => handle(new Request(`http://api.test${path}`, init), NOW, target ?? path);
const post = (path: string, body: unknown, headers: Record<string, string> = {}) => call(path, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "content-type": "application/json", ...headers } });

/** Answers the way the two providers really do. */
function live(request: Sent): Response {
  if (request.url === "https://texel.run/api/v1/gpus") return json(TEXEL_GPUS);
  if (request.url.startsWith("https://latens.trade/api/v1/agent/offers")) return json({ data: LATENS_OFFERS, next_offset: null });
  if (request.url === "https://texel.run/api/v1/instances") return json({ error: { message: "Pay" } }, 402, { "payment-required": base64(texelChallenge()) });
  if (request.url === "https://latens.trade/api/v1/agent/execute") return json(latensChallenge(), 402, { "www-authenticate": "x402" });
  return json({ error: "missing" }, 404);
}

beforeEach(() => {
  sent = [];
  respond = live;
  resetOffers();
  resetRentals();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const request = { url: String(url), method: init.method ?? "GET", headers: new Headers(init.headers), body: String(init.body ?? "") };
    sent.push(request);
    return respond(request);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("addresses", () => {
  it("answers the health check with the mainnet chain", async () => expect(await (await call("/health")).json()).toEqual({ status: "ok", chainId: 4663 }));
  it("refuses wrong methods and unknown addresses", async () => {
    expect((await post("/api/v1/gpu/offers", {})).status).toBe(405);
    expect((await call("/api/v1/gpu/rent")).status).toBe(405);
    for (const path of ["/", "/api", "/api/v1/offers", "/api/v1/rentals", "/api/v1/gpu/rentals/a/end/b", "/api/other/x"]) expect((await call(path)).status, path).toBe(404);
  });
});

describe.each([
  ["texel", "https://texel.run/api/v1"],
  ["latens", "https://latens.trade/api/v1/agent"],
])("the %s proxy", (name, base) => {
  it("passes GET and POST to the fixed address with the query", async () => {
    respond = () => json({ ok: true });
    expect((await call(`/api/${name}/things/1?limit=5&a=b%20c`)).status).toBe(200);
    expect((await post(`/api/${name}/things`, { a: 1 })).status).toBe(200);
    expect(sent.map(({ url, method, body }) => [url, method, body])).toEqual([[`${base}/things/1?limit=5&a=b%20c`, "GET", ""], [`${base}/things`, "POST", '{"a":1}']]);
  });
  it.each(["PUT", "PATCH", "DELETE", "HEAD"])("refuses %s", async (method) => {
    const answer = await call(`/api/${name}/things`, { method });
    expect(answer.status).toBe(405);
    expect(answer.headers.get("allow")).toBe("GET, POST");
    expect(sent).toEqual([]);
  });
  it("never forwards cookies, credentials or internal headers", async () => {
    respond = () => json({});
    await call(`/api/${name}/things`, { headers: { cookie: "a=1", authorization: "Bearer secret", "x-agent-key": "k", "x-forwarded-for": "1.2.3.4", "x-real-ip": "1.2.3.4", origin: "http://api.test", "idempotency-key": "i", "x-payment": "proof" } });
    expect([...sent[0]!.headers.keys()].sort()).toEqual(["accept", "x-payment"]);
  });
  it.each(["/../secret", "/a/../../b", "/%2e%2e/secret", "/%2E./x", "/a/%2e%2e%2fb", "/..%2fx", "/a\\..\\b", "/a%5c..%5cb", "/%252e%252e/x", "/a/./b"])("blocks path traversal: %s", async (path) => {
    const answer = await call("/", {}, `/api/${name}${path}`);
    expect(answer.status).toBe(400);
    expect(sent).toEqual([]);
  });
  it("insists on JSON and a sensible size", async () => {
    expect((await call(`/api/${name}/x`, { method: "POST", body: "a=1", headers: { "content-type": "text/plain" } })).status).toBe(415);
    expect((await call(`/api/${name}/x`, { method: "POST", body: "{}", headers: { "content-type": "application/jsonp" } })).status).toBe(415);
    expect((await post(`/api/${name}/x`, { a: "é".repeat(20_000) })).status).toBe(413);
    expect(sent).toEqual([]);
  });
  it("keeps the payment challenge and drops everything else", async () => {
    respond = () => json({ pay: 1 }, 402, { "payment-required": "abc", "www-authenticate": "x402", "set-cookie": "a=1", server: "x" });
    const answer = await post(`/api/${name}/x`, {});
    expect(answer.status).toBe(402);
    expect(answer.headers.get("payment-required")).toBe("abc");
    expect(answer.headers.get("set-cookie")).toBeNull();
    expect(answer.headers.get("server")).toBeNull();
    expect(answer.headers.get("cache-control")).toBe("no-store");
  });
  it("does not pass on web pages, redirects or huge answers", async () => {
    for (const bad of [new Response("<script>", { headers: { "content-type": "text/html" } }), new Response(null, { status: 302, headers: { location: "https://evil.test" } }), json({ a: "x".repeat(3_000_000) })]) {
      respond = () => bad;
      expect((await call(`/api/${name}/x`)).status).toBe(502);
    }
  });
  it("explains an outage and a timeout", async () => {
    respond = () => Promise.reject(new Error("secret detail"));
    const down = await call(`/api/${name}/x`);
    expect(down.status).toBe(502);
    expect(await down.text()).not.toContain("secret");
    respond = () => Promise.reject(Object.assign(new Error("slow"), { name: "TimeoutError" }));
    expect((await call(`/api/${name}/x`)).status).toBe(504);
  });
});

it("forwards only each provider's own headers", async () => {
  respond = () => json({});
  const headers = { "payment-signature": "s", "x-payment": "p", "x-texel-client": "t", "x-latens-wallet": WALLET, "x-latens-rental-token": "tok" };
  await call("/api/texel/instances/1", { headers });
  await call("/api/latens/offers", { headers });
  await call("/api/latens/rentals/1", { headers });
  const names = sent.map((request) => [...request.headers.keys()].sort());
  expect(names[0]).toEqual(["accept", "payment-signature", "x-payment", "x-texel-client"]);
  expect(names[1]).toEqual(["accept", "x-latens-wallet", "x-payment"]);
  expect(sent[2]!.headers.get("authorization")).toBe("Bearer tok");
});

it("tells safe paths from unsafe ones", () => {
  for (const path of ["gpus", "instances/abc_1-2.3", "rentals/a/extend"]) expect(isSafePath(path), path).toBe(true);
  for (const path of ["", "/", "a//b", "..", "a/..", "a%2fb", "a b", "a\\b", "a?b", "http://x"]) expect(isSafePath(path), path).toBe(false);
  expect(hasTraversal("/api/texel/x?next=../y")).toBe(false);
  for (const name of ["cookie", "x-forwarded-for", "x-real-ip"]) expect(isReadHeader(name)).toBe(false);
});

describe("CORS", () => {
  const from = (origin: string, method = "GET", extra = {}) => call("/api/v1/gpu/offers", { method, headers: { origin, ...extra } });
  it("lets in listed websites and the site itself, and refuses the rest", async () => {
    vi.stubEnv("ALLOWED_ORIGINS", `${SITE}/, https://other.test`);
    const allowed = await from(SITE);
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get("access-control-allow-origin")).toBe(SITE);
    expect(allowed.headers.get("access-control-expose-headers")).toContain("payment-required");
    expect(allowed.headers.get("vary")).toBe("Origin");
    expect((await from("http://api.test")).status).toBe(200);
    for (const origin of ["https://evil.test", "https://riptyde.test.evil.test", "null", "http://riptyde.test"]) {
      const refused = await from(origin);
      expect(refused.status, origin).toBe(403);
      expect(refused.headers.get("access-control-allow-origin")).toBeNull();
    }
  });
  it("answers preflight requests", async () => {
    vi.stubEnv("ALLOWED_ORIGINS", SITE);
    const ok = await from(SITE, "OPTIONS");
    expect(ok.status).toBe(204);
    expect(ok.headers.get("access-control-allow-headers")).toContain("payment-signature");
    expect(ok.headers.get("access-control-allow-credentials")).toBeNull();
    expect((await from("https://evil.test", "OPTIONS")).status).toBe(403);
  });
  it("allows no other website by default, and never blocks agents", async () => {
    expect((await from(SITE)).status).toBe(403);
    expect((await call("/api/v1/gpu/offers")).status).toBe(200);
  });
});

describe("live offers", () => {
  it("maps both providers onto the five credits", async () => {
    const { offers, errors } = await (await call("/api/v1/gpu/offers")).json();
    expect(errors).toEqual([]);
    expect(offers.map((offer: Record<string, unknown>) => [offer.provider, offer.id, offer.sku, offer.available])).toEqual([
      ["latens", "vast:1", "EDDY", true],
      ["latens", "vast:2", "DRIFT", false],
      ["texel", "l40s", "DRIFT", true],
      ["texel", "a100-pcie", "EDDY", false],
      ["latens", "runpod:1", "SURGE", false],
      ["texel", "h100-pcie", "SURGE", true],
      ["texel", "h200-sxm", "CREST", true],
      ["texel", "b200", "SWELL", true],
    ]);
    // 2.023 USDG for an hour at 2.89 credits means a credit costs 0.70 USDG today.
    expect(offers.find(({ id }: { id: string }) => id === "h100-pcie")).toEqual({ provider: "texel", id: "h100-pcie", sku: "SURGE", gpuModel: "H100 PCIe", vramGb: 80, pricePerHourUsd: 2.023, available: true, inStock: true, region: null, payTo: TEXEL });
    expect(offers[0]).toEqual({ provider: "latens", id: "vast:1", sku: "EDDY", gpuModel: "A100 SXM", vramGb: 80, pricePerHourUsd: 0.54, available: true, inStock: true, region: "Texas, US", payTo: LATENS });
  });
  it("filters, and explains bad filters", async () => {
    const { offers } = await (await call("/api/v1/gpu/offers?provider=texel&sku=SURGE")).json();
    expect(offers).toHaveLength(1);
    expect(sent.some(({ url }) => url.includes("latens"))).toBe(false);
    expect((await call("/api/v1/gpu/offers?provider=aws")).status).toBe(400);
    expect((await call("/api/v1/gpu/offers?sku=H100")).status).toBe(400);
  });
  it("reads every page", async () => {
    respond = (request) => (request.url.includes("offset=0") ? json({ data: [LATENS_OFFERS[0]], next_offset: 100 }) : json({ data: [{ ...LATENS_OFFERS[0], id: "vast:9" }], next_offset: null }));
    expect((await (await call("/api/v1/gpu/offers?provider=latens")).json()).offers).toHaveLength(2);
  });
  it("shares one request for 20 seconds", async () => {
    const at = (now: number) => handle(new Request("http://api.test/api/v1/gpu/offers?provider=latens"), now);
    await Promise.all([at(NOW), at(NOW), at(NOW + 19_000)]);
    expect(sent).toHaveLength(1);
    await at(NOW + 21_000);
    expect(sent).toHaveLength(2);
  });
  it("names a provider that is down, and never invents GPUs", async () => {
    respond = (request) => (request.url.includes("latens") ? new Response("down", { status: 500 }) : live(request));
    const partial = await call("/api/v1/gpu/offers");
    const body = await partial.json();
    expect(partial.status).toBe(200);
    expect(body.errors).toEqual([{ provider: "latens", message: "LATENS is not showing its GPUs right now." }]);
    expect(body.offers.every(({ provider }: { provider: string }) => provider === "texel")).toBe(true);
    resetOffers();
    respond = () => json({ unexpected: true });
    const down = await call("/api/v1/gpu/offers");
    expect(down.status).toBe(502);
    expect((await down.json()).offers).toEqual([]);
  });
  it("shows Texel's listed price when the discount cannot be read", async () => {
    respond = (request) => (request.method === "POST" ? json({}, 500) : live(request));
    const { offers } = await (await call("/api/v1/gpu/offers?provider=texel&sku=SURGE")).json();
    expect(offers[0].pricePerHourUsd).toBe(2.89);
  });
});

describe("renting through the agent API", () => {
  const AGENT = { authorization: "Bearer agent-key-number-one", "idempotency-key": "order-1" };
  const texel = { provider: "texel", offerId: "h100-pcie", minutes: 60, maxUsd: 5, sshPublicKey: SSH_KEY };
  const latens = { provider: "latens", offerId: "vast:1", minutes: 120, maxUsd: 5, sshPublicKey: SSH_KEY };
  const rent = (body: unknown, headers: Record<string, string> = {}) => post("/api/v1/gpu/rent", body, { ...AGENT, ...headers });
  const paid = (): Sent[] => sent.filter(({ headers }) => headers.has("payment-signature") || headers.has("x-payment"));
  const accept = (body: object, status = 201) => (request: Sent) => (request.headers.has("payment-signature") || request.headers.has("x-payment") ? json(body, status, { "payment-response": "receipt" }) : live(request));

  it("needs a valid key", async () => {
    expect((await post("/api/v1/gpu/rent", texel, { "idempotency-key": "a" })).status).toBe(401);
    expect((await rent(texel, { authorization: "Bearer short" })).status).toBe(401);
    vi.stubEnv("AGENT_API_KEYS", "approved-1, approved-2");
    expect((await rent(texel)).status).toBe(401);
    expect((await rent(texel, { authorization: "Bearer approved-2" })).status).toBe(402);
    expect(sent.some(({ headers }) => headers.has("authorization"))).toBe(false);
  });
  it("needs an Idempotency-Key and a sensible order", async () => {
    expect((await post("/api/v1/gpu/rent", texel, { authorization: AGENT.authorization })).status).toBe(400);
    for (const bad of [{ provider: "aws" }, { offerId: "../x y" }, { minutes: 9 }, { minutes: 1.5 }, { maxUsd: 0 }, { sshPublicKey: "nope" }]) expect((await rent({ ...texel, ...bad }, { "idempotency-key": JSON.stringify(bad) })).status, JSON.stringify(bad)).toBe(400);
    expect((await rent({ ...latens, minutes: 90 }, { "x-latens-wallet": WALLET })).status).toBe(400);
    expect((await rent(latens)).status).toBe(400);
    expect(sent).toEqual([]);
  });
  it("relays Texel's 402 challenge, then the signed payment", async () => {
    const first = await rent(texel);
    expect(first.status).toBe(402);
    expect(JSON.parse(Buffer.from(first.headers.get("payment-required")!, "base64").toString())).toEqual(texelChallenge());
    expect(JSON.parse(sent[0]!.body)).toEqual({ gpu: "h100-pcie", minutes: 60, sshKey: SSH_KEY });
    respond = accept({ id: "inst_1", status: "starting" });
    const second = await rent(texel, { "payment-signature": "signed" });
    expect(second.status).toBe(201);
    expect(second.headers.get("payment-response")).toBe("receipt");
    expect(await second.json()).toEqual({ provider: "texel", id: "inst_1", rental: { id: "inst_1", status: "starting" } });
    expect(paid()[0]!.headers.get("payment-signature")).toBe("signed");
  });
  it("relays LATENS' challenge and proof of payment", async () => {
    const first = await rent(latens, { "x-latens-wallet": WALLET });
    expect(first.status).toBe(402);
    expect((await first.json()).accepts).toHaveLength(2);
    expect(JSON.parse(sent.at(-1)!.body)).toMatchObject({ offerId: "vast:1", gpuModel: "A100 SXM", durationHours: 2, paymentAsset: "USDG", maxSpendUsd: 5, walletAddress: WALLET });
    respond = accept({ rentalId: "r-1", rentalAccessToken: "tok" }, 200);
    expect((await rent(latens, { "x-latens-wallet": WALLET, "x-payment": "proof" })).status).toBe(201);
    expect(paid()[0]!.headers.get("x-latens-wallet")).toBe(WALLET);
    respond = () => json({ status: "running" });
    expect((await call("/api/v1/gpu/rentals/r-1", { headers: AGENT })).status).toBe(200);
    expect(sent.at(-1)!.url).toBe("https://latens.trade/api/v1/agent/rentals/r-1");
    expect(sent.at(-1)!.headers.get("authorization")).toBe("Bearer tok");
    expect((await post("/api/v1/gpu/rentals/r-1/end", {}, AGENT)).status).toBe(409);
  });
  it("stops at the agent's own limit", async () => expect((await rent({ ...texel, maxUsd: 2 })).status).toBe(422));
  it.each([["another payee", { payTo: WALLET }], ["another token", { asset: WALLET }], ["another network", { network: "eip155:1" }]])("refuses a challenge that names %s", async (_name, change) => {
    respond = () => json({}, 402, { "payment-required": base64(texelChallenge("1000", change)) });
    expect((await rent(texel)).status).toBe(502);
  });

  it("replays a finished order instead of paying twice", async () => {
    respond = accept({ id: "inst_1" });
    const all = await Promise.all([rent(texel, { "payment-signature": "one" }), rent(texel, { "payment-signature": "one" }), rent(texel, { "payment-signature": "two" })]);
    expect(all.map(({ status }) => status)).toEqual([201, 201, 201]);
    expect(paid()).toHaveLength(1);
    expect((await rent({ ...texel, minutes: 30 }, { "payment-signature": "one" })).status).toBe(409);
  });
  it("never lets a second payment follow one with no clear answer", async () => {
    respond = () => Promise.reject(Object.assign(new Error("slow"), { name: "TimeoutError" }));
    expect((await rent(texel, { "payment-signature": "one" })).status).toBe(504);
    respond = accept({ id: "inst_1" });
    expect((await rent(texel, { "payment-signature": "two" })).status).toBe(409);
    expect((await rent(texel, { "payment-signature": "one" })).status).toBe(201);
  });
  it("allows a new payment after Texel clearly turned one down", async () => {
    respond = () => json({ error: "busy" }, 503);
    expect((await rent(texel, { "payment-signature": "one" })).status).toBe(503);
    respond = accept({ id: "inst_1" });
    expect((await rent(texel, { "payment-signature": "two" })).status).toBe(201);
  });
  it("never invites a second LATENS payment when the first has not been seen yet", async () => {
    const wallet = { "x-latens-wallet": WALLET };
    expect((await rent(latens, { ...wallet, "x-payment": "one" })).status).toBe(402);
    expect((await rent(latens, { ...wallet, "x-payment": "two" })).status).toBe(409);
    respond = accept({ rentalId: "r-1", rentalAccessToken: "tok" }, 200);
    expect((await rent(latens, { ...wallet, "x-payment": "one" })).status).toBe(201);
  });
  it("keeps each agent's rentals private", async () => {
    respond = accept({ id: "inst_1" });
    await rent(texel, { "payment-signature": "one" });
    respond = () => json({ id: "inst_1", status: "running" });
    const other = { "x-agent-key": "another-agent-key-here" };
    expect((await call("/api/v1/gpu/rentals/inst_1", { headers: other })).status).toBe(404);
    expect((await post("/api/v1/gpu/rentals/inst_1/end", {}, other)).status).toBe(404);
    expect((await call("/api/v1/gpu/rentals/inst_1")).status).toBe(401);
    expect(await (await call("/api/v1/gpu/rentals/inst_1", { headers: { "x-agent-key": "agent-key-number-one" } })).json()).toMatchObject({ provider: "texel", id: "inst_1", rental: { status: "running" } });
    expect((await post("/api/v1/gpu/rentals/inst_1/end", {}, AGENT)).status).toBe(200);
    expect(sent.at(-1)!.url).toBe("https://texel.run/api/v1/instances/inst_1/terminate");
  });
});

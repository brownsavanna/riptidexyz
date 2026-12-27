import { beforeEach, describe, expect, it } from "vitest";
import { DEMO_TIMING } from "@/data/mockData";
import { changeRental, createRental, getRental, listOffers, resetAgentStore } from "@/lib/agentApi";

const NOW = 1_800_000_000_000;
const READY = NOW + DEMO_TIMING.paidMs + DEMO_TIMING.healthCheckMs;
const order = { gpu: "H100", hours: 4, operatorId: "sample-operator-c", payWith: "credits", maxPayment: 4, access: "jupyter" };
const send = (body: unknown, key: string | null = "order-1", type = "application/json") =>
  createRental(new Request("http://localhost/api/v1/rentals", { method: "POST", headers: { "Content-Type": type, ...(key ? { "Idempotency-Key": key } : {}) }, body: typeof body === "string" ? body : JSON.stringify(body) }), NOW);
const read = async (response: Response) => ({ status: response.status, body: await response.json() });

beforeEach(resetAgentStore);

describe("agent API", () => {
  it("lists offers, cheapest first, marked as sample data", async () => {
    const { status, body } = await read(listOffers(new URL("http://localhost/?gpu=H100&hours=4"), NOW));
    expect(status).toBe(200);
    expect(body).toMatchObject({ sampleData: true, credit: "SURGE" });
    expect(body.offers[0]).toMatchObject({ operatorId: "sample-operator-c", totalUsdg: 8.976 });
    expect(listOffers(new URL("http://localhost/?gpu=nope"), NOW).status).toBe(400);
    expect(listOffers(new URL("http://localhost/?gpu=H100&hours=0"), NOW).status).toBe(400);
  });

  it("rents in one request and hands over the connection", async () => {
    const created = await read(await send(order));
    expect(created).toMatchObject({ status: 201, body: { status: "paid", connection: null } });
    const running = await read(getRental(created.body.id, READY));
    expect(running.body).toMatchObject({ status: "running", connection: expect.stringContaining(".invalid") });
  });

  it("never charges twice for a repeated request", async () => {
    const first = await read(await send(order));
    const second = await read(await send(order));
    expect(second).toMatchObject({ status: 200, body: { id: first.body.id } });
    expect((await send({ ...order, hours: 5 })).status).toBe(409);
  });

  it("refunds a failed GPU automatically, with the deposit", async () => {
    const { body } = await read(await send({ ...order, simulateFailure: true }));
    const after = await read(getRental(body.id, READY));
    expect(after.body).toMatchObject({ status: "refunded", refund: { usdg: 10.736, reason: "failed-health-check" } });
    expect(changeRental(body.id, "refund", READY).status).toBe(200);
  });

  it("reserves first and starts later", async () => {
    const { body } = await read(await send({ ...order, start: "later" }));
    expect(body.reservedUntil).not.toBeNull();
    expect(changeRental(body.id, "start", NOW + 1).status).toBe(200);
    expect(changeRental(body.id, "start", NOW + 2).status).toBe(409);
    expect((await read(getRental(body.id, READY + 1))).body.status).toBe("running");
  });

  it("rejects bad requests with a clear status", async () => {
    expect((await send(order, null)).status).toBe(400);
    expect((await send("{")).status).toBe(400);
    expect((await send("null")).status).toBe(400);
    expect((await send(order, "k", "text/plain")).status).toBe(415);
    expect((await send("x".repeat(10_001))).status).toBe(413);
    expect((await send({ ...order, maxPayment: 1 })).status).toBe(422);
    expect((await send({ ...order, access: "ssh", sshPublicKey: "bad" })).status).toBe(422);
    expect((await send({ ...order, payWith: "cash" })).status).toBe(400);
    expect(getRental("R-0", NOW).status).toBe(404);
    expect(changeRental("R-0", "delete", NOW).status).toBe(404);
  });
});

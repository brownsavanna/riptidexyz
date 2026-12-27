import { beforeEach, expect, it } from "vitest";
import { resetAgentStore } from "@/lib/agentApi";
import { handle } from "@/server/app";

const NOW = 1_800_000_000_000;
const call = (path: string, method = "GET", body?: object) =>
  handle(new Request(`http://localhost${path}`, { method, headers: { "Content-Type": "application/json", "Idempotency-Key": "k1" }, body: body && JSON.stringify(body) }), NOW);

beforeEach(resetAgentStore);

it("answers the health check", async () => expect((await call("/health")).status).toBe(200));

it("serves every agent address", async () => {
  expect((await call("/api/v1/offers?gpu=A100&hours=2")).status).toBe(200);
  const created = await call("/api/v1/rentals", "POST", { gpu: "A100", hours: 2, operatorId: "sample-operator-b", payWith: "usdg", maxPayment: 5, start: "later" });
  expect(created.status).toBe(201);
  const { id } = await created.json();
  expect((await call(`/api/v1/rentals/${id}`)).status).toBe(200);
  expect((await call(`/api/v1/rentals/${id}/start`, "POST")).status).toBe(200);
});

it("rejects wrong methods and unknown addresses", async () => {
  expect((await call("/api/v1/offers", "POST", {})).status).toBe(405);
  expect((await call("/api/v1/rentals")).status).toBe(405);
  expect((await call("/api/v1/rentals/R-1/start/now", "POST")).status).toBe(404);
  expect((await call("/")).status).toBe(404);
});

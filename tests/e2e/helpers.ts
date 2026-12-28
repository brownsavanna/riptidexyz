import { expect, test as base, type Page } from "@playwright/test";
import { LATENS_OFFERS } from "../unit/fixtures";

export const RPC = process.env.CHAIN_TEST_RPC ?? "";
const PAY = [402, 404, 502];

/** Every test also fails on a page error or a browser console error. */
export const test = base.extend<{ watchErrors: void }>({
  watchErrors: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error" && !PAY.some((status) => message.text().includes(`status of ${status}`))) problems.push(message.text());
      });
      await use();
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

export const TEXEL = "0x0F9Ca8534Fe3E2282d3E483861319381219445f0";
export const LATENS = "0x4a1E1fa45ad73CFD51850cEE668C80FdD68E6a81";
const texel = (id: string, sku: string, gpuModel: string, vramGb: number, pricePerHourUsd: number) => ({ provider: "texel", id, sku, gpuModel, vramGb, pricePerHourUsd, available: true, inStock: true, region: null, payTo: TEXEL });
export const OFFERS = [
  texel("h100-pcie", "SURGE", "H100 PCIe", 80, 2.02),
  texel("h200-sxm", "CREST", "H200 SXM", 141, 3.7),
  texel("l40s", "DRIFT", "L40S", 48, 0.76),
  { provider: "latens", id: LATENS_OFFERS[0]!.id, sku: "EDDY", gpuModel: "A100 SXM", vramGb: 80, pricePerHourUsd: 0.54, available: true, inStock: true, region: "Texas, US", payTo: LATENS },
  { provider: "latens", id: "runpod:1", sku: "SURGE", gpuModel: "H100 PCIe", vramGb: 80, pricePerHourUsd: 1.99, available: false, inStock: true, region: null, payTo: LATENS },
];

/** Fixed offers, so the tests never depend on which GPUs are free today. */
export const mockOffers = (page: Page, body: object = { offers: OFFERS, errors: [], updatedAt: 1 }, status = 200) => page.route("**/api/v1/gpu/offers", (route) => route.fulfill({ status, json: body }));

/** Answers balance reads without the real network. */
export const mockNetwork = (page: Page) =>
  page.route("https://rpc.mainnet.chain.robinhood.com/**", async (route) => {
    const answer = ({ id, method }: { id: number; method: string }) => ({ jsonrpc: "2.0", id, result: method === "eth_call" ? `0x${(25_000_000).toString(16).padStart(64, "0")}` : "0x1237" });
    const body = route.request().postDataJSON();
    await route.fulfill({ json: Array.isArray(body) ? body.map(answer) : answer(body) });
  });

export const PAGES = ["/", "/trade", "/gpu", "/liquidity", "/activity", "/portfolio", "/docs", ...(process.env.NEXT_PUBLIC_LEGAL_DRAFT === "1" ? ["/terms", "/privacy"] : [])];

export async function connect(page: Page) {
  await page.getByRole("banner").getByRole("button", { name: "Connect Wallet" }).click();
  await page.getByRole("button", { name: "Test Wallet" }).click();
  await expect(page.getByRole("button", { name: "Disconnect" })).toBeVisible();
}

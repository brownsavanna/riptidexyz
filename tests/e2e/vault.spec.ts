import type { Page } from "@playwright/test";
import { expect, test } from "./helpers";

/**
 * Real transactions against a private copy of the chain on this computer. Needs `anvil --chain-id 46630`, and a build
 * made with NEXT_PUBLIC_TESTNET_RPC_URL and NEXT_PUBLIC_VAULT_ADDRESS pointing at it. Skipped otherwise.
 */
const RPC = process.env.VAULT_TEST_RPC ?? "";
const DEPLOY_URL = process.env.VAULT_TEST_DEPLOY_URL ?? "";
test.skip(!RPC, "needs a local chain");
test.describe.configure({ mode: "serial" });

async function rpc(method: string, params: unknown[] = []) {
  const response = await fetch(RPC, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return (await response.json()).result;
}

async function installWallet(page: Page, address: string) {
  await page.addInitScript(
    ({ address, rpcUrl }) => {
      const state = { sent: 0, decline: false };
      Object.assign(window, { testWallet: state });
      const provider = {
        request: async ({ method, params }: { method: string; params?: unknown[] }) => {
          if (method === "eth_accounts" || method === "eth_requestAccounts") return [address];
          if (method === "wallet_requestPermissions") return [{ parentCapability: "eth_accounts", caveats: [{ type: "restrictReturnedAccounts", value: [address] }] }];
          if (method === "wallet_switchEthereumChain") return null;
          if (method === "eth_sendTransaction") {
            if (state.decline) throw Object.assign(new Error("User rejected the request."), { code: 4001 });
            state.sent += 1;
          }
          const response = await fetch(rpcUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: params ?? [] }) });
          const { result, error } = await response.json();
          if (error) throw Object.assign(new Error(error.message), error);
          return result;
        },
        on: () => undefined,
        removeListener: () => undefined,
      };
      const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "00000000-0000-4000-8000-000000000002", name: "Test Wallet", icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>", rdns: "invalid.test.chain" }, provider }) }));
      window.addEventListener("eip6963:requestProvider", announce);
      announce();
    },
    { address, rpcUrl: RPC },
  );
}

const wallet = (page: Page) => page.evaluate(() => (window as unknown as { testWallet: { sent: number } }).testWallet.sent);

async function connect(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("banner").getByRole("button", { name: "Connect wallet" }).click();
  await page.getByRole("button", { name: "Test Wallet" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
}

test("the owner deploys the Vault from their wallet", async ({ page, isMobile }) => {
  test.skip(!DEPLOY_URL || isMobile, "needs npm run deploy:page");
  await installWallet(page, (await rpc("eth_accounts"))[0]);
  await page.goto(`${DEPLOY_URL}/deploy`);
  await page.getByRole("button", { name: "Choose a wallet" }).click();
  await page.getByRole("button", { name: "Test Wallet" }).click();
  await page.getByRole("button", { name: "Deploy to the testnet" }).click();
  await expect(page.getByText("The Vault is deployed and answering.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("vault-address")).toHaveText(process.env.NEXT_PUBLIC_VAULT_ADDRESS ?? "");
});

test("the deploy page is not on the public website", async ({ page }) => {
  expect((await page.goto("/deploy"))?.status()).toBe(404);
});

test("a connected wallet claims, buys, sells and shows up on the scoreboard", async ({ page, isMobile }) => {
  await installWallet(page, (await rpc("eth_accounts"))[isMobile ? 2 : 1]);
  await page.goto("/trade");
  await connect(page, isMobile);
  await page.getByRole("button", { name: "Get 1,000 test USDG" }).click();
  await expect(page.getByText("1,000 test USDG is in your wallet.")).toBeVisible();
  await expect(page.getByText("You have 1,000 tUSDG")).toBeVisible();
  await expect(page.getByRole("button", { name: "Test USDG claimed today" })).toBeDisabled();

  await page.getByLabel("Test USDG to spend").fill("1000.5");
  await expect(page.getByText("Enter a smaller amount.")).toBeVisible();
  await page.getByLabel("Test USDG to spend").fill("0.000001");
  await expect(page.getByText("Amount too small after the fee.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Mint SURGE Credits" })).toBeDisabled();
  await page.getByLabel("Test USDG to spend").fill("100");
  await page.evaluate(() => Object.assign((window as unknown as { testWallet: object }).testWallet, { decline: true }));
  await page.getByRole("button", { name: "Mint SURGE Credits" }).click();
  await expect(page.getByText("You declined the request in your wallet")).toBeVisible();
  await page.evaluate(() => Object.assign((window as unknown as { testWallet: object }).testWallet, { decline: false }));

  const before = await wallet(page);
  await page.getByRole("button", { name: "Mint SURGE Credits" }).click();
  await expect(page.getByText("Bought. The network confirmed your trade.")).toBeVisible();
  expect((await wallet(page)) - before).toBe(2);
  await expect(page.getByText("You have 900 tUSDG")).toBeVisible();
  await expect(page.getByRole("link", { name: "See it on the testnet explorer" })).toHaveAttribute("href", /\/tx\/0x[0-9a-f]{64}$/);

  await page.locator("label", { hasText: "Sell" }).click();
  await page.getByRole("button", { name: "Max" }).click();
  await page.getByRole("button", { name: "Redeem SURGE Credits" }).click();
  await expect(page.getByText("Sold. The network confirmed your trade.")).toBeVisible();
  await expect(page.getByText("You have 0 SURGE")).toBeVisible();

  await page.goto("/activity");
  const board = page.getByRole("region", { name: "Testnet scoreboard" });
  await expect(board).toContainText("since the Vault was deployed");
  await expect(board).toContainText(/Sells\s*[1-9]/);
});

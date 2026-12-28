import type { Page } from "@playwright/test";
import { OFFERS, connect, expect, mockNetwork, mockOffers, test } from "./helpers";
import { SSH_KEY, base64, texelChallenge } from "../unit/fixtures";

const ADDRESS = "0x1111111111111111111111111111111111111111";
/** Set it for the tests as well as the build, so both know that phone wallets are on. */
const PHONE_WALLETS_ON = Boolean(process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID);
const OTHER = "0x2222222222222222222222222222222222222222";

/** A stand-in wallet extension that announces itself the way real ones do. It starts on Ethereum, not Robinhood Chain. */
async function installWallet(page: Page, options: { decline?: boolean; refuseSwitch?: boolean } = {}) {
  await page.addInitScript(
    ({ address, decline, refuseSwitch }) => {
      const listeners: Record<string, ((value: unknown) => void)[]> = {};
      const calls: string[] = [];
      let chainId = "0x1";
      let accounts: string[] = sessionStorage.getItem("test-wallet") ? [address] : [];
      const fail = (code: number, message: string) => Object.assign(new Error(message), { code });
      const provider = {
        request: async ({ method, params }: { method: string; params?: { chainId: string }[] }) => {
          calls.push(method);
          if (method === "eth_chainId") return chainId;
          if (method === "eth_accounts") return accounts;
          if (method === "eth_requestAccounts" || method === "wallet_requestPermissions") {
            if (decline) throw fail(4001, "User rejected the request.");
            accounts = [address];
            sessionStorage.setItem("test-wallet", "1");
            return method === "eth_requestAccounts" ? accounts : [{ parentCapability: "eth_accounts", caveats: [{ type: "restrictReturnedAccounts", value: accounts }] }];
          }
          if (method === "wallet_switchEthereumChain") {
            if (refuseSwitch) throw fail(-32000, "Cannot switch");
            chainId = params![0]!.chainId;
            listeners.chainChanged?.forEach((listener) => listener(chainId));
            return null;
          }
          if (method === "wallet_revokePermissions") {
            accounts = [];
            sessionStorage.removeItem("test-wallet");
            return null;
          }
          throw fail(4200, `Unsupported: ${method}`);
        },
        on: (event: string, listener: (value: unknown) => void) => (listeners[event] ??= []).push(listener),
        removeListener: (event: string, listener: (value: unknown) => void) => (listeners[event] = (listeners[event] ?? []).filter((item) => item !== listener)),
      };
      Object.assign(window, {
        testWallet: {
          calls,
          chain: () => chainId,
          change: (next: string[]) => {
            accounts = next;
            listeners.accountsChanged?.forEach((listener) => listener(next));
          },
        },
      });
      const announce = () =>
        window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "00000000-0000-4000-8000-000000000001", name: "Test Wallet", icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>", rdns: "invalid.test.wallet" }, provider }) }));
      window.addEventListener("eip6963:requestProvider", announce);
      announce();
    },
    { address: ADDRESS, ...options },
  );
}

test.beforeEach(async ({ page }) => {
  await mockNetwork(page);
  await mockOffers(page);
});

const openWallets = (page: Page) => page.getByRole("banner").getByRole("button", { name: "Connect Wallet" }).click();
const pill = async (page: Page, isMobile: boolean) => {
  if (isMobile) await page.getByRole("button", { name: "Open menu" }).click();
  return page.getByRole("banner").getByTitle(/^0x/).filter({ visible: true });
};

type TestWindow = Window & { testWallet: { calls: string[]; chain: () => string; change: (accounts: string[]) => void } };

test("connects on Robinhood Chain, survives a refresh, follows the account and disconnects", async ({ page, isMobile }) => {
  await installWallet(page);
  await page.goto("/");
  await connect(page);
  await expect(await pill(page, isMobile)).toHaveText("0x1111…1111Robinhood Chain");
  expect(await page.evaluate(() => (window as unknown as TestWindow).testWallet.chain())).toBe("0x1237");

  await page.reload();
  await expect(page.getByRole("button", { name: "Disconnect" })).toBeVisible();
  await page.waitForTimeout(1_000);
  await page.evaluate((next) => (window as unknown as TestWindow).testWallet.change([next]), OTHER);
  await expect(await pill(page, isMobile)).toHaveText("0x2222…2222Robinhood Chain");

  const calls = await page.evaluate(() => (window as unknown as TestWindow).testWallet.calls);
  expect(calls.filter((method) => /send|sign/i.test(method))).toEqual([]);
  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByRole("banner").getByRole("button", { name: "Connect Wallet" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("banner").getByRole("button", { name: "Connect Wallet" })).toBeVisible();
});

test("shows no address once the wallet disconnects", async ({ page }) => {
  await installWallet(page);
  await page.goto("/");
  await connect(page);
  await page.evaluate(() => (window as unknown as TestWindow).testWallet.change([]));
  await expect(page.getByRole("banner").getByRole("button", { name: "Connect Wallet" })).toBeVisible();
});

test("explains a declined request", async ({ page }) => {
  await installWallet(page, { decline: true });
  await page.goto("/");
  await openWallets(page);
  await page.getByRole("button", { name: "Test Wallet" }).click();
  await expect(page.getByText("You declined the request in your wallet")).toBeVisible();
});

test("refuses a wallet that stays on another network", async ({ page }) => {
  await installWallet(page, { refuseSwitch: true });
  await page.goto("/");
  await openWallets(page);
  await page.getByRole("button", { name: "Test Wallet" }).click();
  await expect(page.getByText("Your wallet did not switch to Robinhood Chain.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Disconnect" })).toHaveCount(0);
});

/** WalletConnect's relay, answering without the real network. No phone ever replies. */
const mockRelay = (page: Page) =>
  page.routeWebSocket(/relay\.walletconnect/, (socket) => {
    socket.onMessage((message) => {
      const { id, method } = JSON.parse(String(message)) as { id: number; method?: string };
      if (method) socket.send(JSON.stringify({ id, jsonrpc: "2.0", result: method.endsWith("ubscribe") ? "a".repeat(64) : true }));
    });
  });

test.describe("wallet apps on a phone", () => {
  test.skip(!PHONE_WALLETS_ON, "Needs a build with NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID");

  test("shows each wallet's icon, then a code to scan, and contacts nobody before that", async ({ page }) => {
    const outside: string[] = [];
    page.on("request", (request) => /walletconnect|reown/.test(new URL(request.url()).host) && outside.push(request.url()));
    page.on("websocket", (socket) => outside.push(socket.url()));
    await mockRelay(page);
    await page.goto("/");
    await openWallets(page);
    const dialog = page.getByRole("dialog");
    await expect(dialog.locator("img")).toHaveCount(6);
    for (const icon of await dialog.locator("img").all()) expect(await icon.evaluate((image: HTMLImageElement) => image.decode().then(() => image.naturalWidth))).toBeGreaterThan(0);
    expect(outside).toEqual([]);
    for (const button of await dialog.getByRole("button").all()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await dialog.getByRole("button", { name: "Trust Wallet" }).click();
    await expect(dialog.getByRole("img", { name: "Connection code to scan with Trust Wallet" })).toBeVisible({ timeout: 30_000 });
    await dialog.getByRole("button", { name: "Choose another wallet" }).click();
    await dialog.getByRole("button", { name: "MetaMask" }).click();
    await expect(dialog.getByRole("img", { name: "Connection code to scan with MetaMask" })).toBeVisible();
  });
});

test.describe("on a phone without a wallet in the browser", () => {
  test.use({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });

  test("offers to open the same page in a wallet app, or copy its link", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => void Object.assign(window, { copied: text }) } }));
    await page.goto("/trade");
    const host = new URL(page.url()).host;
    await openWallets(page);
    if (PHONE_WALLETS_ON) await page.getByText("Not working? Try another way").click();
    await expect(page.getByRole("link", { name: "Open in MetaMask" })).toHaveAttribute("href", `https://link.metamask.io/dapp/${host}/trade`);
    await page.getByRole("button", { name: "Copy link for another wallet" }).click();
    await expect(page.getByRole("button", { name: "Link copied" })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { copied: string }).copied)).toBe(`https://${host}/trade`);
  });

  test("connects as usual inside a wallet app's own browser", async ({ page }) => {
    await installWallet(page);
    await page.goto("/trade");
    await openWallets(page);
    await expect(page.getByRole("link", { name: "Open in MetaMask" })).toHaveCount(0);
    await page.getByRole("button", { name: "Test Wallet" }).click();
    await expect(page.getByRole("button", { name: "Disconnect" })).toBeVisible();
  });
});

test("keeps an exact price with its own GPU when that GPU leaves the list", async ({ page }) => {
  await installWallet(page);
  await page.route("**/api/texel/instances", (route) => route.fulfill({ status: 402, headers: { "payment-required": base64(texelChallenge("2030000")) }, json: {} }));
  await page.goto("/gpu?credit=SURGE");
  await connect(page);
  await page.getByLabel("SSH public key").fill(SSH_KEY);
  await page.getByRole("button", { name: "Get exact price" }).click();
  const panel = page.getByRole("complementary");
  await expect(panel.getByRole("button", { name: "Pay 2.03 USDG" })).toBeVisible();
  await expect(panel.getByText("H100 PCIe")).toBeVisible();

  const others = [{ ...OFFERS[0]!, id: "h100-sxm", gpuModel: "H100 SXM", pricePerHourUsd: 2.79 }];
  await mockOffers(page, { offers: others, errors: [], updatedAt: 2 });
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByRole("radio", { name: /H100 SXM/ })).toBeVisible();
  await expect(panel.getByText("H100 PCIe")).toBeVisible();
  await expect(panel.getByText("H100 SXM")).toHaveCount(0);
});

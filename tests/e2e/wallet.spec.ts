import type { Page } from "@playwright/test";
import { expect, test } from "./helpers";

const ADDRESS = "0x1111111111111111111111111111111111111111";
const OTHER = "0x2222222222222222222222222222222222222222";

/** A stand-in wallet extension that announces itself the way real ones do. It starts on Ethereum, not the testnet. */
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

async function openWallets(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("banner").getByRole("button", { name: "Connect wallet" }).click();
}

type TestWindow = Window & { testWallet: { calls: string[]; chain: () => string; change: (accounts: string[]) => void } };
const savedLabel = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("riptyde:session") ?? "null")?.label ?? null);

test("connects on the testnet, survives a refresh, follows the account and signs out", async ({ page, isMobile }) => {
  await installWallet(page);
  await page.goto("/");
  await openWallets(page, isMobile);
  await page.getByRole("button", { name: "Test Wallet" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  expect(await savedLabel(page)).toBe("0x1111…1111");
  expect(await page.evaluate(() => (window as unknown as TestWindow).testWallet.chain())).toBe("0xb626");

  await page.reload();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await page.waitForTimeout(1_000);
  await page.evaluate((next) => (window as unknown as TestWindow).testWallet.change([next]), OTHER);
  await expect.poll(() => savedLabel(page)).toBe("0x2222…2222");

  const calls = await page.evaluate(() => (window as unknown as TestWindow).testWallet.calls);
  expect(calls.filter((method) => /send|sign/i.test(method))).toEqual([]);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("banner").getByRole("button", { name: "Sign in" })).toBeVisible();
});

test("signs out when the wallet disconnects", async ({ page, isMobile }) => {
  await installWallet(page);
  await page.goto("/");
  await openWallets(page, isMobile);
  await page.getByRole("button", { name: "Test Wallet" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await page.evaluate(() => (window as unknown as TestWindow).testWallet.change([]));
  await expect(page.getByRole("banner").getByRole("button", { name: "Sign in" })).toBeVisible();
});

test("explains a declined request", async ({ page, isMobile }) => {
  await installWallet(page, { decline: true });
  await page.goto("/");
  await openWallets(page, isMobile);
  await page.getByRole("button", { name: "Test Wallet" }).click();
  await expect(page.getByText("You declined the request in your wallet")).toBeVisible();
});

test("refuses a wallet that stays on another network", async ({ page, isMobile }) => {
  await installWallet(page, { refuseSwitch: true });
  await page.goto("/");
  await openWallets(page, isMobile);
  await page.getByRole("button", { name: "Test Wallet" }).click();
  await expect(page.getByText("Your wallet did not switch to Robinhood Chain Testnet.")).toBeVisible();
  expect(await savedLabel(page)).toBeNull();
});

test.describe("on a phone without a wallet in the browser", () => {
  test.use({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });

  test("offers to open the same page in a wallet app, or copy its link", async ({ page, isMobile }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => void Object.assign(window, { copied: text }) } }));
    await page.goto("/trade");
    const host = new URL(page.url()).host;
    await openWallets(page, isMobile);
    await expect(page.getByRole("link", { name: "Open in MetaMask" })).toHaveAttribute("href", `https://link.metamask.io/dapp/${host}/trade`);
    await page.getByRole("button", { name: "Copy link for another wallet" }).click();
    await expect(page.getByRole("button", { name: "Link copied" })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { copied: string }).copied)).toBe(`https://${host}/trade`);
  });

  test("connects as usual inside a wallet app's own browser", async ({ page, isMobile }) => {
    await installWallet(page);
    await page.goto("/trade");
    await openWallets(page, isMobile);
    await expect(page.getByRole("link", { name: "Open in MetaMask" })).toHaveCount(0);
    await page.getByRole("button", { name: "Test Wallet" }).click();
    await expect.poll(() => savedLabel(page)).toBe("0x1111…1111");
  });
});

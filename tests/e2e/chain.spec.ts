import type { Page } from "@playwright/test";
import { createPublicClient, encodeDeployData, encodeFunctionData, erc20Abi, getAddress, http, parseSignature, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { escrowAbi, vaultAbi } from "../../src/contracts/abi";
import { escrowBytecode } from "../../src/contracts/bytecode";
import { SSH_KEY, USDG, base64, latensChallenge, texelChallenge } from "../unit/fixtures";
import { LATENS, RPC, TEXEL, connect, expect, mockOffers, test } from "./helpers";

/**
 * Real transactions against a private copy of Robinhood Chain on this computer, with the real USDG and LATENS contracts:
 *   anvil --fork-url https://rpc.mainnet.chain.robinhood.com --chain-id 4663 --port 8599
 * The website must be built with NEXT_PUBLIC_RPC_URL and both contract addresses pointing at it. The deploy
 * page puts the Vault there as OWNER's first transaction, and the escrow test deploys the escrow as ESCROW_DEPLOYER's. Only the answers of the
 * Texel and LATENS websites are stand-ins. Skipped unless CHAIN_TEST_RPC is set.
 */
const DEPLOY_URL = process.env.CHAIN_TEST_DEPLOY_URL ?? "";
const OWNER = "0x00000000000000000000000000000000000A11cE";
const ESCROW_DEPLOYER = "0x0000000000000000000000000000000000E5C404";
const VAULT = process.env.NEXT_PUBLIC_VAULT_ADDRESS as Address;
const ESCROW = process.env.NEXT_PUBLIC_ESCROW_ADDRESS as Address;
test.skip(!RPC, "needs a private copy of the network");
test.describe.configure({ mode: "serial" });

const client = createPublicClient({ transport: http(RPC) });
const rpc = (method: string, ...params: unknown[]) => client.request({ method, params } as never) as Promise<unknown>;
const usdg = (account: Address) => client.readContract({ address: USDG, abi: erc20Abi, functionName: "balanceOf", args: [account] });
const TRANSFER = [{ type: "function", name: "transferWithAuthorization", stateMutability: "nonpayable", inputs: ["address", "address", "uint256", "uint256", "uint256", "bytes32", "uint8", "bytes32", "bytes32"].map((type) => ({ type })), outputs: [] }] as const;

/** A wallet with a throwaway key made for this test. */
async function installWallet(page: Page, account: Address, sign?: (typed: string) => Promise<Hex>) {
  await rpc("anvil_impersonateAccount", account);
  await rpc("anvil_setBalance", account, "0x8ac7230489e80000");
  await rpc("anvil_dealERC20", account, USDG, "0x3b9aca00");
  if (sign) await page.exposeFunction("signForTest", sign);
  await page.addInitScript(
    ({ account, url }) => {
      const state = { sent: 0, decline: false };
      const send = async (method: string, params: unknown[]) => {
        const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
        const { result, error } = await response.json();
        if (error) throw Object.assign(new Error(error.message), error);
        return result;
      };
      const tools = window as unknown as { signForTest: (typed: string) => Promise<string> };
      Object.assign(window, { testWallet: state });
      const provider = {
        request: async ({ method, params = [] }: { method: string; params?: unknown[] }) => {
          if (method === "eth_accounts" || method === "eth_requestAccounts") return [account];
          if (method === "wallet_requestPermissions") return [{ parentCapability: "eth_accounts", caveats: [{ type: "restrictReturnedAccounts", value: [account] }] }];
          if (method === "wallet_switchEthereumChain") return null;
          if (method === "eth_sendTransaction" || method === "eth_signTypedData_v4") {
            if (state.decline) throw Object.assign(new Error("User rejected the request."), { code: 4001 });
            state.sent += 1;
          }
          return method === "eth_signTypedData_v4" ? tools.signForTest(params[1] as string) : send(method, params);
        },
        on: () => undefined,
        removeListener: () => undefined,
      };
      const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "00000000-0000-4000-8000-000000000002", name: "Test Wallet", icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>", rdns: "invalid.test.chain" }, provider }) }));
      window.addEventListener("eip6963:requestProvider", announce);
      announce();
    },
    { account, url: RPC },
  );
}
const sent = (page: Page) => page.evaluate(() => (window as unknown as { testWallet: { sent: number } }).testWallet.sent);
const decline = (page: Page, value: boolean) => page.evaluate((next) => Object.assign((window as unknown as { testWallet: object }).testWallet, { decline: next }), value);
const send = async (from: Address, to: Address | undefined, data: Hex) => {
  await rpc("anvil_impersonateAccount", from);
  await rpc("anvil_setBalance", from, "0x8ac7230489e80000");
  const hash = (await rpc("eth_sendTransaction", { from, to, data })) as Hex;
  expect((await client.waitForTransactionReceipt({ hash })).status).toBe("success");
};
const readVault = (functionName: "accruedFees" | "totalReserve" | "feeRecipient" | "owner" | "treasuryShareBps") => client.readContract({ address: VAULT, abi: vaultAbi, functionName });
const newWallet = () => privateKeyToAccount(generatePrivateKey());

test("the owner deploys and sets up the Vault from their wallet", async ({ page, isMobile }) => {
  test.skip(!DEPLOY_URL || isMobile, "needs npm run deploy:page");
  await installWallet(page, OWNER);
  await page.goto(`${DEPLOY_URL}/deploy`);
  await page.getByRole("button", { name: "Choose a wallet" }).click();
  await page.getByRole("button", { name: "Test Wallet" }).click();
  await page.getByRole("button", { name: "Deploy to Robinhood Chain" }).click();
  await expect(page.getByText("The Vault is deployed, and Texel and LATENS are approved.")).toBeVisible({ timeout: 60_000 });
  expect(await sent(page)).toBe(3);
  const shown = page.getByTestId("deployed");
  await expect(shown).toContainText(`NEXT_PUBLIC_VAULT_ADDRESS=${VAULT}`);
  await expect(shown).not.toContainText("ESCROW");
  await expect(shown).toContainText(/NEXT_PUBLIC_DEPLOY_BLOCK=\d+/);
  expect([await readVault("owner"), await readVault("feeRecipient")]).toEqual([getAddress(OWNER), getAddress(OWNER)]);
  expect(await readVault("treasuryShareBps")).toBe(10_000n);
  for (const vendor of [TEXEL, LATENS]) expect(await client.readContract({ address: VAULT, abi: vaultAbi, functionName: "isVendor", args: [vendor as Address] })).toBe(true);
});

test("a wallet buys credits, redeems them and appears in the activity", async ({ page }) => {
  await mockOffers(page);
  await installWallet(page, newWallet().address);
  await page.goto("/trade");
  await connect(page);
  await expect(page.getByText("You have 1,000 USDG")).toBeVisible();
  const box = page.getByLabel("USDG to spend");
  await box.fill("1000.5");
  await expect(page.getByText("Enter a smaller amount.")).toBeVisible();
  await box.fill("600");
  await expect(page.getByText("The Vault takes up to 500 USDG in one trade")).toBeVisible();
  await box.fill("0.000001");
  await expect(page.getByText("Amount too small after the fee.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Mint SURGE Credits" })).toBeDisabled();
  await box.fill("100");
  await decline(page, true);
  await page.getByRole("button", { name: "Mint SURGE Credits" }).click();
  await expect(page.getByText("You declined the request in your wallet")).toBeVisible();
  await decline(page, false);
  await page.getByRole("button", { name: "Mint SURGE Credits" }).click();
  await expect(page.getByText("Bought. The network confirmed your trade.")).toBeVisible();
  expect(await sent(page)).toBe(2);
  await expect(page.getByText("You have 900 USDG")).toBeVisible();
  await expect(page.getByRole("link", { name: "See it on Blockscout" })).toHaveAttribute("href", /^https:\/\/robinhoodchain\.blockscout\.com\/tx\/0x[0-9a-f]{64}$/);

  await page.locator("label", { hasText: "Redeem" }).click();
  await page.getByRole("button", { name: "Max" }).click();
  await page.getByRole("button", { name: "Redeem SURGE Credits" }).click();
  await expect(page.getByText("Redeemed. The network confirmed your trade.")).toBeVisible();
  await expect(page.getByText("You have 0 SURGE")).toBeVisible();

  await page.goto("/activity");
  await page.getByLabel("Only my activity").check();
  await expect(page.getByText("2 results")).toBeVisible();
  await expect(page.getByText("100.00 USDG").first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Live scoreboard" })).toContainText(/Redemptions\s*[1-9]/);
  await page.goto("/liquidity");
  await expect(page.getByRole("region", { name: "SURGE" })).toContainText("Backing");
  await expect(page.getByText("All of it goes to Riptyde, so it does not add to the backing.")).toBeVisible();
});

test("claiming sends the fees, and nothing else, to the fee recipient", async () => {
  const [fees, reserve, before, held] = [(await readVault("accruedFees")) as bigint, await readVault("totalReserve"), await usdg(OWNER), await usdg(VAULT)];
  // 0.25% of the 100 USDG purchase, and of the redemption after it.
  expect(fees).toBeGreaterThan(490_000n);
  expect(held).toBe((reserve as bigint) + fees);
  await send(newWallet().address, VAULT, encodeFunctionData({ abi: vaultAbi, functionName: "claimFees" }));
  expect((await usdg(OWNER)) - before).toBe(fees);
  expect([await readVault("accruedFees"), await readVault("totalReserve"), await usdg(VAULT)]).toEqual([0n, reserve, reserve]);
});

test("a signed USDG payment starts a Texel GPU, and the real USDG contract accepts it", async ({ page }) => {
  await mockOffers(page);
  const account = newWallet();
  await installWallet(page, account.address, (typed) => account.signTypedData(JSON.parse(typed)));
  let paid = 0;
  await page.route("**/api/texel/instances", async (route) => {
    const header = route.request().headers()["payment-signature"];
    if (!header) return route.fulfill({ status: 402, headers: { "payment-required": base64(texelChallenge("337167")) }, json: {} });
    const { payload } = JSON.parse(Buffer.from(header, "base64").toString());
    const { from, to, value, validAfter, validBefore, nonce } = payload.authorization;
    const { r, s, v, yParity } = parseSignature(payload.signature);
    // Settles the way Texel does: anyone may submit the signed payment.
    const { request } = await client.simulateContract({ address: USDG, abi: TRANSFER, functionName: "transferWithAuthorization", args: [from, to, BigInt(value), BigInt(validAfter), BigInt(validBefore), nonce, Number(v ?? BigInt(27 + yParity)), r, s], account: OWNER });
    await rpc("anvil_impersonateAccount", OWNER);
    const hash = (await rpc("eth_sendTransaction", { from: OWNER, to: USDG, data: encodeFunctionData({ abi: TRANSFER, functionName: "transferWithAuthorization", args: request.args as never }) })) as Hex;
    expect((await client.waitForTransactionReceipt({ hash })).status).toBe("success");
    paid += 1;
    return route.fulfill({ status: 201, json: { id: "inst_1", status: "starting" } });
  });
  let state = "running";
  await page.route("**/api/texel/instances/inst_1", (route) => route.fulfill({ json: { id: "inst_1", status: state, ssh: { user: "root", host: "203.0.113.9", port: 22022 }, creditsLastSeconds: 600, jupyter: { port: 8888, token: "secret" } } }));
  await page.route("**/api/texel/instances/inst_1/terminate", (route) => ((state = "terminated"), route.fulfill({ json: { ok: true } })));

  await page.goto("/gpu");
  await connect(page);
  await page.getByRole("button", { name: "10 min" }).click();
  await page.getByLabel("SSH public key").fill(SSH_KEY);
  await page.getByRole("button", { name: "Get exact price" }).click();
  const before = await usdg(TEXEL);
  await page.getByRole("button", { name: "Pay 0.337167 USDG" }).click();
  await expect(page.getByText("Paid. Your GPU is starting")).toBeVisible();
  expect(paid).toBe(1);
  expect(await sent(page)).toBe(1);
  expect((await usdg(TEXEL)) - before).toBe(337_167n);
  expect(await usdg(account.address)).toBe(1_000_000_000n - 337_167n);

  await page.getByRole("link", { name: "Open My GPUs" }).click();
  await expect(page.getByText("ssh root@203.0.113.9 -p 22022", { exact: true })).toBeVisible();
  await expect(page.getByText("10 min", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "End this rental" }).click();
  await page.getByRole("button", { name: "End rental" }).click();
  await expect(page.getByText("This rental has ended.")).toBeVisible();
  await expect(page.getByRole("button", { name: "End this rental" })).toHaveCount(0);
});

test("a GPU that Texel will not start costs nothing", async ({ page }) => {
  await mockOffers(page);
  const account = newWallet();
  await installWallet(page, account.address, (typed) => account.signTypedData(JSON.parse(typed)));
  await page.route("**/api/texel/instances", (route) => route.fulfill(route.request().headers()["payment-signature"] ? { status: 503, json: {} } : { status: 402, headers: { "payment-required": base64(texelChallenge("337167", {})) }, json: {} }));
  await page.goto("/gpu");
  await connect(page);
  await page.getByLabel("SSH public key").fill(SSH_KEY);
  await page.getByRole("button", { name: "Get exact price" }).click();
  await decline(page, true);
  await page.getByRole("button", { name: /^Pay / }).click();
  await expect(page.getByText("You declined the request in your wallet")).toBeVisible();
  expect(await usdg(account.address)).toBe(1_000_000_000n);
});

test("credits pay for a LATENS GPU, and an undelivered one is refunded by LATENS' real escrow", async ({ page }) => {
  await mockOffers(page);
  const account = newWallet().address;
  await installWallet(page, account);
  await page.goto("/trade?credit=EDDY");
  await connect(page);
  await page.getByLabel("USDG to spend").fill("20");
  await page.getByRole("button", { name: "Mint EDDY Credits" }).click();
  await expect(page.getByText("Bought. The network confirmed your trade.")).toBeVisible();

  const leaseId = generatePrivateKey();
  const proofs: { quoteId: string; txHash: Hex }[] = [];
  await page.route("**/api/latens/execute", (route) => {
    const proof = route.request().headers()["x-payment"];
    if (!proof) return route.fulfill({ status: 402, json: latensChallenge({ leaseId }) });
    proofs.push(JSON.parse(Buffer.from(proof, "base64").toString()));
    return route.fulfill({ status: 502, json: { error: { message: "No host answered." } } });
  });
  await page.goto("/gpu?credit=EDDY");
  await page.getByLabel("SSH public key").fill(SSH_KEY);
  await page.locator("label", { hasText: "Use credits" }).click();
  await page.getByRole("button", { name: "Get exact price" }).click();
  const [mine, escrow] = [await usdg(account), await usdg(LATENS)];
  await page.getByRole("button", { name: "Pay 0.59 USDG" }).click();
  await expect(page.getByText(/LATENS has not started this GPU\. No host answered\. Your payment is safe/)).toBeVisible();
  expect((await usdg(LATENS)) - escrow).toBe(590_000n);
  // The redeemed credits covered the whole price.
  expect(await usdg(account)).toBeGreaterThanOrEqual(mine);
  expect(proofs[0]?.quoteId).toBe("q-1");
  expect((await client.getTransactionReceipt({ hash: proofs[0]!.txHash })).to).toBe(getAddress(LATENS).toLowerCase());

  await page.goto("/portfolio");
  await expect(page.getByText("Not confirmed", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Take my payment back" })).toHaveCount(0);
  const before = await rpc("evm_snapshot");
  await rpc("evm_increaseTime", 1_860);
  await rpc("evm_mine");
  await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem("riptyde:rentals")!);
    saved[0].createdAt -= 31 * 60_000;
    localStorage.setItem("riptyde:rentals", JSON.stringify(saved));
  });
  await page.reload();
  const beforeRefund = await usdg(account);
  await page.getByRole("button", { name: "Take my payment back" }).click();
  await expect(page.getByText("Your whole payment came back to your wallet.")).toBeVisible();
  expect((await usdg(account)) - beforeRefund).toBe(590_000n);
  // Puts the clock back, so payments signed in later tests are not already out of date.
  await rpc("evm_revert", before);
});

test("a renter takes a payment back from our own escrow before the GPU starts", async ({ page }) => {
  await mockOffers(page);
  const [renter, operator] = [newWallet().address, newWallet().address];
  await installWallet(page, renter);
  if (!(await client.getCode({ address: ESCROW }))) await send(ESCROW_DEPLOYER, undefined, encodeDeployData({ abi: escrowAbi, bytecode: escrowBytecode, args: [USDG, OWNER, newWallet().address] }));
  const { timestamp } = await client.getBlock();
  await send(operator, ESCROW, encodeFunctionData({ abi: escrowAbi, functionName: "setTerms", args: [true, 0] }));
  await send(renter, USDG, encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [ESCROW, 25_000_000n] }));
  await send(renter, ESCROW, encodeFunctionData({ abi: escrowAbi, functionName: "createReservation", args: [generatePrivateKey(), operator, 25_000_000n, 0n, timestamp + 3_600n] }));
  expect(await usdg(renter)).toBe(975_000_000n);

  await page.goto("/portfolio");
  await connect(page);
  const card = page.getByRole("article", { name: /^Escrow rental/ });
  await expect(card).toContainText("25.00 USDG");
  await expect(card.getByText("Reserved", { exact: true })).toBeVisible();
  await card.getByRole("button", { name: "Return the payment" }).click();
  await expect(card.getByText("Refunded", { exact: true })).toBeVisible();
  expect(await usdg(renter)).toBe(1_000_000_000n);
});

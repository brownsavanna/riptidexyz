import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { domainSeparator, recoverTypedDataAddress, toFunctionSelector } from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PROVIDERS, RPC_URL, USDG_ADDRESS, explorerTx, readAddress, robinhoodChain } from "@/config/network";
import { vaultAbi } from "@/contracts/abi";
import { CREDIT_SYMBOLS, creditForGpu } from "@/data/credits";
import { backendWarning } from "@/lib/backendWarning";
import { checkStillHeld, latensEscrowAbi, readStatus } from "@/lib/launch";
import { cheapest } from "@/lib/offers";
import { fromBase64Json, readLatensRequest, readTexelRequest, texelAuthorization, texelPaymentHeader } from "@/lib/payments";
import { sshKeyProblem } from "@/lib/ssh";
import { creditsFor, feeSplit, isTooSmall, minimumOut, quote } from "@/lib/vault";
import { LATENS, SSH_KEY, TEXEL, USDG, WALLET, base64, latensChallenge, texelChallenge } from "./fixtures";

vi.setConfig({ testTimeout: 60_000 });
afterEach(() => vi.unstubAllEnvs());
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

describe("the network", () => {
  it("is Robinhood Chain and nothing else", async () => {
    const { wagmiConfig } = await import("@/lib/chain");
    expect(wagmiConfig.chains.map(({ id, name }) => [id, name])).toEqual([[4663, "Robinhood Chain"]]);
    expect(robinhoodChain.nativeCurrency).toEqual({ name: "Ether", symbol: "ETH", decimals: 18 });
    expect(robinhoodChain).not.toHaveProperty("testnet");
    expect(RPC_URL).toBe("https://rpc.mainnet.chain.robinhood.com");
    expect(explorerTx("0x1")).toBe("https://robinhoodchain.blockscout.com/tx/0x1");
    expect([USDG_ADDRESS, PROVIDERS.texel.payTo, PROVIDERS.latens.payTo]).toEqual([USDG, TEXEL, LATENS]);
  });
  it("takes addresses and the RPC from the settings, and refuses bad ones", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_RPC_URL", "https://rpc.example.test");
    vi.stubEnv("NEXT_PUBLIC_VAULT_ADDRESS", WALLET);
    const settings = await import("@/config/network");
    expect([settings.RPC_URL, settings.VAULT_ADDRESS, settings.ESCROW_ADDRESS]).toEqual(["https://rpc.example.test", WALLET, null]);
    expect(readAddress("X", " ")).toBeNull();
    for (const bad of ["0x123", `0x${"0".repeat(40)}`, "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d169"]) expect(() => readAddress("X", bad)).toThrow("X must be");
  });
  it("leaves no old label or network in the site, the README or the settings", () => {
    const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "src", "public", "scripts", "README.md", ".env.example", "next.config.ts"], { encoding: "utf8" }).split("\n").filter((file) => file && !file.endsWith("bytecode.ts"));
    const old = /prototype|sample|\bdemo\b|planned|testnet|faucet|46_?630/i;
    expect(files.filter((file) => old.test(readFileSync(file, "utf8")))).toEqual([]);
  });
});

it("matches GPUs to credits by the exact chip", () => {
  const cases = { "H100 PCIe": "SURGE", "h100-nvl": "SURGE", "h200nvl PCIe": "CREST", B200: "SWELL", "A100 SXM": "EDDY", L40S: "DRIFT", GH200: null, GB200: null, B300: null, L40: null, "RTX A1000": null };
  for (const [model, credit] of Object.entries(cases)) expect(creditForGpu(model), model).toBe(credit);
});

describe("paying Texel", () => {
  it("signs exactly what USDG checks", async () => {
    const request = readTexelRequest(base64(texelChallenge("337167")));
    const account = privateKeyToAccount(generatePrivateKey());
    const typed = texelAuthorization(request, account.address, `0x${"01".repeat(32)}`, 1_800_000_000);
    // The value the real USDG contract returns from DOMAIN_SEPARATOR().
    expect(domainSeparator({ domain: typed.domain })).toBe("0x7a3d7400b27830f4f91c2c16a082486d67c1befecaec2f53b33f1f35d5b62036");
    expect(typed.message).toMatchObject({ to: TEXEL, value: 337_167n, validAfter: 0n, validBefore: 1_800_000_120n });
    const signature = await account.signTypedData(typed);
    expect(await recoverTypedDataAddress({ ...typed, signature })).toBe(account.address);
    const header = fromBase64Json(texelPaymentHeader(request, typed.message, signature));
    expect(header).toMatchObject({ x402Version: 2, accepted: texelChallenge("337167").accepts[0], payload: { signature, authorization: { from: account.address, value: "337167", validBefore: "1800000120" } } });
  });
  it.each([{ payTo: WALLET }, { asset: WALLET }, { network: "eip155:8453" }, { scheme: "upto" }, { amount: "0" }, { amount: "-1" }, { amount: "1e9" }])("refuses a changed request: %j", (change) => {
    expect(() => readTexelRequest(base64(texelChallenge("1000", change)))).toThrow("nothing was paid");
  });
  it("refuses a missing or broken request", () => {
    for (const bad of [null, "", "%%%", base64({}), base64({ x402Version: 1, accepts: [] })]) expect(() => readTexelRequest(bad)).toThrow("nothing was paid");
  });
});

describe("paying LATENS", () => {
  it("picks the escrow, not the plain transfer", () => {
    expect(readLatensRequest(latensChallenge())).toMatchObject({ amount: 590_000n, quoteId: "q-1", duration: 3_600n, feeBps: 100, supplier: "0x304Ba12941910E932ed92D650A66391f527d2d29" });
  });
  it.each([{ escrowContract: WALLET }, { tokenAddress: WALLET }, { chainId: 1 }, { leaseId: "0x12" }, { maxAmountRequired: "0" }, { expiresAt: "soon" }, { supplier: "x" }])("refuses a changed request: %j", (change) => {
    expect(() => readLatensRequest(latensChallenge(change))).toThrow("nothing was paid");
  });
  it("calls the functions the deployed escrow has", () => {
    expect(latensEscrowAbi.map((item) => toFunctionSelector(item))).toEqual(["0xaf3addda", "0x6c8e8e9c", "0xcc6c3372"]);
    // Neither payment function returns anything. Expecting a value would stop every payment.
    expect(latensEscrowAbi.slice(0, 2).map(({ outputs }) => outputs)).toEqual([[], []]);
  });
});

describe("Vault pricing", () => {
  const fresh = { reserve: 0n, supply: 0n, startPrice: 2_460_000n };
  it("matches the contract's own tests", () => {
    expect(quote(fresh, "buy", 100_000_000n, 25n)).toEqual({ out: 40_548_780n, fee: 250_000n });
    const held = { reserve: 498_750_000n, supply: 377_840_909n, startPrice: 1_320_000n };
    const gross = (held.supply * 1_818_750_000n) / (held.supply + 1_000_000_000n);
    expect(quote(held, "sell", held.supply, 25n).out).toBe(gross - (gross * 25n + 9_999n) / 10_000n);
  });
  it("finds the fewest credits that cover a price", () => {
    const credit = { reserve: 812_345_678n, supply: 300_000_001n, startPrice: 2_460_000n };
    for (const fee of [0n, 25n, 200n]) {
      for (const price of [1n, 337_167n, 590_000n, 250_000_000n]) {
        const amount = creditsFor(credit, price, fee);
        expect(quote(credit, "sell", amount, fee).out).toBeGreaterThanOrEqual(price);
        expect(quote(credit, "sell", amount - 2n, fee).out).toBeLessThan(price);
      }
    }
  });
  it("says where the fee goes", () => {
    expect(feeSplit(10_000n)).toMatch(/^All of it goes to \w+, so it does not add to the backing/);
    expect(feeSplit(5_000n)).toMatch(/^50% of it goes to .* The rest stays in that credit's reserve/);
    expect(feeSplit(3_333n)).toMatch(/^33\.33% /);
    expect(feeSplit(0n)).toMatch(/^All of it stays in that credit's reserve/);
  });
  it("reads every value the Vault reports", () => {
    const status = vaultAbi.find((item) => "name" in item && item.name === "snapshot" && item.type === "function")!.outputs[1]!;
    expect((status as unknown as { components: { name: string }[] }).components.map(({ name }) => name)).toEqual(["usdg", "allowance", "feeBps", "maxMintPerTx", "maxVaultUsdgCap", "totalReserve", "accruedFees", "treasuryShareBps", "mintPaused"]);
  });
  it("applies slippage and spots dust", () => {
    expect(minimumOut(1_000_000n, 0.5)).toBe(995_000n);
    expect(isTooSmall(1n, 0.5)).toBe(true);
    expect(isTooSmall(2n, 0.5)).toBe(false);
  });
  it("keeps the credits in the contract's order", () => {
    const source = readFileSync("contracts/src/RiptydeVault.sol", "utf8");
    expect([...source.matchAll(/_add\(\d, "[^"]+", "(\w+)"/g)].map(([, symbol]) => symbol)).toEqual([...CREDIT_SYMBOLS]);
  });
});

it("reads connection details, and never invents them", () => {
  expect(readStatus({ status: "running", ssh: { user: "root", host: "1.2.3.4", port: 22022 }, creditsLastSeconds: 600, jupyter: { port: 8888, token: "t" } })).toEqual({ state: "running", ssh: "ssh root@1.2.3.4 -p 22022", secondsLeft: 600, jupyter: { port: "8888", token: "t" } });
  expect(readStatus({ rental: { status: "running", sshHost: "gpu.example", sshPort: 40022 } }).ssh).toBe("ssh root@gpu.example -p 40022");
  expect(readStatus({ ssh: "ssh root@host -p 22" }).ssh).toBe("ssh root@host -p 22");
  for (const bad of [null, {}, { ssh: "ssh x; rm -rf ~" }, { ssh: { host: "a b", port: 1 } }, { ssh: { host: "x", port: "$(id)" } }]) expect(readStatus(bad).ssh).toBeNull();
});

it("checks SSH keys", () => {
  expect(sshKeyProblem(`${SSH_KEY} me@pc`)).toBeNull();
  expect(sshKeyProblem("-----BEGIN OPENSSH PRIVATE KEY-----")).toMatch(/private key/);
  for (const bad of ["", "ssh-ed25519", "ssh-ed25519 AAAA", `${SSH_KEY}\n${SSH_KEY}`]) expect(sshKeyProblem(bad)).toBeTruthy();
});

it("only counts GPUs that can be rented as the cheapest", () => {
  const base = { provider: "texel", id: "a", sku: "SURGE", gpuModel: "H100", vramGb: 80, inStock: true, region: null, payTo: TEXEL } as const;
  expect(cheapest([{ ...base, pricePerHourUsd: 1, available: false }, { ...base, pricePerHourUsd: 3, available: true }, { ...base, pricePerHourUsd: 2, available: true }], "SURGE")?.pricePerHourUsd).toBe(2);
  expect(cheapest([], "SURGE")).toBeNull();
});

it("warns when production has no backend", () => {
  expect(backendWarning({ NODE_ENV: "production" })).toContain("BACKEND_URL");
  expect(backendWarning({ NODE_ENV: "production", BACKEND_URL: "https://a.test" })).toBeNull();
});

describe("docs and the deploy page", () => {
  it.each([["", "Not live yet"], [WALLET, WALLET]])("describes the contracts truthfully with the Vault address set to %j", async (vault, shown) => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_VAULT_ADDRESS", vault);
    const { default: DocsPage } = await import("@/app/docs/page");
    const page = text(renderToStaticMarkup(createElement(DocsPage)));
    expect(page).toContain(shown);
    expect(page).toContain("Neither has been audited");
    expect(page).toContain("chain ID 4663");
    expect(page).toContain("counted apart from the reserves");
    expect(page).not.toContain("It stays in the reserve");
  });
  it.each([undefined, "", "0", "true", " 1", "11"])("answers 404 when SHOW_DEPLOY_PAGE is %j", async (value) => {
    vi.stubEnv("SHOW_DEPLOY_PAGE", value);
    const { default: Page } = await import("@/app/deploy/page");
    expect(() => Page()).toThrow(expect.objectContaining({ digest: expect.stringContaining("404") }));
  });
  it("keeps the deploy script free of keys", () => {
    const script = readFileSync("contracts/script/DeployMainnet.s.sol", "utf8");
    expect(script).not.toMatch(/PRIVATE_KEY|envUint|0x[0-9a-fA-F]{64}/);
    for (const name of ["USDG_ADDRESS", "TEXEL_VENDOR", "LATENS_VENDOR"]) expect(script).toContain(name);
    // Only the Vault is deployed for now.
    expect(script).not.toMatch(/escrow|arbiter/i);
  });
});

it("refuses to pay once a price has run out, or is about to", () => {
  expect(() => checkStillHeld({ expiresAt: Date.now() + 60_000 })).not.toThrow();
  for (const expiresAt of [Date.now() + 5_000, Date.now() - 1]) expect(() => checkStillHeld({ expiresAt })).toThrow("this payment was not sent");
  const launch = readFileSync("src/lib/launch.ts", "utf8");
  expect(launch).toMatch(/await allowUsdg\(account, escrow[^\n]*\n\s*checkStillHeld\(launch\);/);
});

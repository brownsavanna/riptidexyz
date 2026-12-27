import { isAddress, zeroAddress, type Address } from "viem";
import { getConnection, readContract, simulateContract, switchChain, waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { testUsdgAbi, vaultAbi } from "@/contracts/abi";
import { wagmiConfig } from "./chain";
import { FlowError } from "./engine";
import { robinhoodTestnetChain } from "./testnet";
import { CREDIT_SYMBOLS, type CreditSymbol } from "./types";

function readVaultAddress(): Address | null {
  const value = process.env.NEXT_PUBLIC_VAULT_ADDRESS?.trim();
  if (!value) return null;
  if (!isAddress(value) || value === zeroAddress) throw new Error("NEXT_PUBLIC_VAULT_ADDRESS must be the address of the deployed Vault.");
  return value;
}

/** The deployed testnet Vault, or null while wallet trading is switched off. */
export const VAULT_ADDRESS = readVaultAddress();
const chainId = robinhoodTestnetChain.id;

export interface ChainCredit {
  startPrice: bigint;
  reserve: bigint;
  supply: bigint;
  fees: bigint;
  buys: bigint;
  sells: bigint;
  usdgIn: bigint;
  usdgOut: bigint;
  balance: bigint;
}

export interface VaultSnapshot {
  credits: Record<CreditSymbol, ChainCredit>;
  usdg: bigint;
  allowance: bigint;
  nextClaimAt: bigint;
}

export async function readVault(vault: Address, account: Address = zeroAddress): Promise<VaultSnapshot> {
  const [list, own] = await readContract(wagmiConfig, { address: vault, abi: vaultAbi, functionName: "snapshot", args: [account], chainId });
  // The contract keeps the credits in the same order as CREDIT_SYMBOLS.
  const [SURGE, CREST, SWELL, EDDY, DRIFT] = list;
  return { credits: { SURGE, CREST, SWELL, EDDY, DRIFT }, ...own };
}

const ONE = 1_000_000n;
const VIRTUAL_CREDITS = 1_000n * ONE;
const fee = (amount: bigint) => (amount * 25n + 9_999n) / 10_000n;
type Priced = Pick<ChainCredit, "reserve" | "supply" | "startPrice">;

/** The Vault's own pricing, in base units. The contract checks the minimum again when the trade lands. */
export function quoteOnChain(credit: Priced, side: "buy" | "sell", amount: bigint) {
  const dollars = credit.reserve + (VIRTUAL_CREDITS * credit.startPrice) / ONE;
  const supply = credit.supply + VIRTUAL_CREDITS;
  if (side === "buy") return { out: ((amount - fee(amount)) * supply) / dollars, fee: fee(amount) };
  const gross = (amount * dollars) / supply;
  return { out: gross - fee(gross), fee: fee(gross) };
}

export const onChainBacking = (credit: Priced) =>
  Number(((credit.reserve + (VIRTUAL_CREDITS * credit.startPrice) / ONE) * ONE) / (credit.supply + VIRTUAL_CREDITS)) / 1e6;

/** Slippage is in percent, with up to six decimals. */
export const minimumOnChain = (out: bigint, slippagePct: number) => (out * BigInt(Math.round((100 - slippagePct) * 1e6))) / 100_000_000n;

/** True when fees and rounding would leave nothing. The Vault turns these trades away with AmountTooSmall. */
export const isTooSmallOnChain = (out: bigint, slippagePct: number) => minimumOnChain(out, slippagePct) === 0n;

function find(error: unknown, test: (item: { code?: unknown; name?: unknown; message?: unknown; data?: { errorName?: unknown } }) => boolean): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { cause } = error as { cause?: unknown };
  return test(error) || (cause !== error && find(cause, test));
}

export const wasDeclined = (error: unknown) => find(error, ({ code, name }) => code === 4001 || name === "UserRejectedRequestError");

const REASONS: Record<string, string> = {
  BelowMinimum: "The price moved past your slippage limit, so the trade stopped. Check the new price and try again.",
  AmountTooSmall: "That amount is too small to trade.",
  NotEnoughBalance: "You do not have enough to do that.",
  ClaimTooSoon: "You can get test USDG once a day. Please try again later.",
};

/** Turns a wallet or network error into plain English. Only for failures before the main request was sent. */
export function explain(error: unknown): FlowError {
  if (error instanceof FlowError) return error;
  if (wasDeclined(error)) return new FlowError("You declined the request in your wallet, so it was not sent.");
  for (const [name, message] of Object.entries(REASONS)) if (find(error, ({ data }) => data?.errorName === name)) return new FlowError(message);
  if (find(error, ({ name, message }) => name === "InsufficientFundsError" || /insufficient funds/i.test(String(message)))) {
    return new FlowError(`Your wallet needs a little test ETH on ${robinhoodTestnetChain.name} to pay the network fee.`);
  }
  return new FlowError("Your wallet or the network could not start this. Check your wallet's activity, then try again.");
}

async function connectedAccount(): Promise<Address> {
  const connection = getConnection(wagmiConfig);
  if (!connection.address) throw new FlowError("Your wallet is not connected. Connect it and try again.");
  if (connection.chainId !== chainId) await switchChain(wagmiConfig, { chainId });
  return connection.address;
}

async function confirm(hash: `0x${string}`): Promise<`0x${string}`> {
  let status: string;
  try {
    ({ status } = await waitForTransactionReceipt(wagmiConfig, { hash, chainId, timeout: 120_000 }));
  } catch {
    throw new FlowError("This was sent, but the network has not confirmed it yet. Check your wallet's activity before you try again.");
  }
  if (status !== "success") throw new FlowError("The network rejected this. Your tokens did not move, but the network fee was used.");
  return hash;
}

const usdgAddress = (vault: Address) => readContract(wagmiConfig, { address: vault, abi: vaultAbi, functionName: "usdg", chainId });

export async function claimTestUsdg(vault: Address) {
  let hash;
  try {
    const account = await connectedAccount();
    const { request } = await simulateContract(wagmiConfig, { address: await usdgAddress(vault), abi: testUsdgAbi, functionName: "claim", account, chainId });
    hash = await writeContract(wagmiConfig, request);
  } catch (error) {
    throw explain(error);
  }
  return confirm(hash);
}

/** Buying asks the wallet twice: once to allow this exact amount of test USDG, then for the trade itself. */
export async function tradeOnChain(vault: Address, order: { side: "buy" | "sell"; credit: CreditSymbol; amount: bigint; minimum: bigint }, onStep: (step: string) => void) {
  const id = BigInt(CREDIT_SYMBOLS.indexOf(order.credit));
  let hash;
  try {
    const account = await connectedAccount();
    if (order.side === "buy" && (await readVault(vault, account)).allowance < order.amount) {
      onStep("Allow test USDG in your wallet (1 of 2)");
      const { request } = await simulateContract(wagmiConfig, { address: await usdgAddress(vault), abi: testUsdgAbi, functionName: "approve", args: [vault, order.amount], account, chainId });
      await confirm(await writeContract(wagmiConfig, request));
      onStep("Confirm the trade in your wallet (2 of 2)");
    }
    const { request } = await simulateContract(wagmiConfig, { address: vault, abi: vaultAbi, functionName: order.side, args: [id, order.amount, order.minimum], account, chainId });
    hash = await writeContract(wagmiConfig, request);
  } catch (error) {
    throw explain(error);
  }
  onStep("Waiting for the network");
  return confirm(hash);
}

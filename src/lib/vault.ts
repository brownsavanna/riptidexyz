import { zeroAddress, type Address, type Hex } from "viem";
import { readContract, simulateContract, writeContract } from "wagmi/actions";
import { PROVIDERS, robinhoodChain, type ProviderId } from "@/config/network";
import { SITE } from "@/config/site";
import { vaultAbi } from "@/contracts/abi";
import type { CreditSymbol } from "@/data/credits";
import { wagmiConfig } from "./chain";
import { allowUsdg, confirmTransaction, connectedAccount, explain } from "./wallet";

const chainId = robinhoodChain.id;

export interface ChainCredit {
  token: Address;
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
  feeBps: bigint;
  maxMintPerTx: bigint;
  maxVaultUsdgCap: bigint;
  totalReserve: bigint;
  /** Treasury fees waiting to be claimed. Not part of any reserve. */
  accruedFees: bigint;
  /** The part of each fee that goes to the treasury, out of 10,000. */
  treasuryShareBps: bigint;
  mintPaused: boolean;
}

export async function readVault(vault: Address, account: Address = zeroAddress): Promise<VaultSnapshot> {
  const [list, status] = await readContract(wagmiConfig, { address: vault, abi: vaultAbi, functionName: "snapshot", args: [account], chainId });
  // The contract keeps the credits in the same order as CREDIT_SYMBOLS.
  const [SURGE, CREST, SWELL, EDDY, DRIFT] = list;
  return { credits: { SURGE, CREST, SWELL, EDDY, DRIFT }, ...status };
}

const ONE = 1_000_000n;
const VIRTUAL_CREDITS = 1_000n * ONE;
const feeOf = (amount: bigint, feeBps: bigint) => (amount * feeBps + 9_999n) / 10_000n;
/** Where each fee goes now, as a sentence that follows one about the fee. */
export function feeSplit(treasuryShareBps: bigint) {
  if (treasuryShareBps === 0n) return "All of it stays in that credit's reserve and slowly raises its backing.";
  if (treasuryShareBps === 10_000n) return `All of it goes to ${SITE.name}, so it does not add to the backing.`;
  return `${Number(treasuryShareBps) / 100}% of it goes to ${SITE.name}. The rest stays in that credit's reserve and slowly raises its backing.`;
}
type Priced = Pick<ChainCredit, "reserve" | "supply" | "startPrice">;
export type Side = "buy" | "sell";

/** The Vault's own pricing, in base units. The contract checks the minimum again when the trade lands. */
export function quote(credit: Priced, side: Side, amount: bigint, feeBps: bigint) {
  const dollars = credit.reserve + (VIRTUAL_CREDITS * credit.startPrice) / ONE;
  const supply = credit.supply + VIRTUAL_CREDITS;
  if (side === "buy") {
    const fee = feeOf(amount, feeBps);
    return { out: ((amount - fee) * supply) / dollars, fee };
  }
  const gross = (amount * dollars) / supply;
  const fee = feeOf(gross, feeBps);
  return { out: gross - fee, fee };
}

/** The fewest credits that redeem for at least this much USDG. */
export function creditsFor(credit: Priced, usdg: bigint, feeBps: bigint): bigint {
  const dollars = credit.reserve + (VIRTUAL_CREDITS * credit.startPrice) / ONE;
  const supply = credit.supply + VIRTUAL_CREDITS;
  let amount = (usdg * 10_000n * supply) / ((10_000n - feeBps) * dollars);
  while (quote(credit, "sell", amount, feeBps).out < usdg) amount += 1n;
  return amount;
}

export const backingOf = (credit: Priced) => Number(((credit.reserve + (VIRTUAL_CREDITS * credit.startPrice) / ONE) * ONE) / (credit.supply + VIRTUAL_CREDITS)) / 1e6;

/** Slippage is in percent, with up to six decimals. */
export const minimumOut = (out: bigint, slippagePct: number) => (out * BigInt(Math.round((100 - slippagePct) * 1e6))) / 100_000_000n;

/** True when fees and rounding would leave nothing. The Vault turns these trades away with AmountTooSmall. */
export const isTooSmall = (out: bigint, slippagePct: number) => minimumOut(out, slippagePct) === 0n;

/** Buying asks the wallet twice at most: once to allow this exact amount of USDG, then for the trade itself. */
export async function trade(vault: Address, order: { side: Side; token: Address; amount: bigint; minimum: bigint; account: Address }, onStep: (step: string) => void): Promise<Hex> {
  let hash: Hex;
  try {
    const account = await connectedAccount(order.account);
    const call = { address: vault, abi: vaultAbi, args: [order.token, order.amount, order.minimum], account, chainId } as const;
    if (order.side === "buy") {
      await allowUsdg(account, vault, order.amount, onStep);
      onStep("Confirm the trade in your wallet");
      const { request } = await simulateContract(wagmiConfig, { ...call, functionName: "mint" });
      hash = await writeContract(wagmiConfig, request);
    } else {
      onStep("Confirm the trade in your wallet");
      const { request } = await simulateContract(wagmiConfig, { ...call, functionName: "redeemUsdg" });
      hash = await writeContract(wagmiConfig, request);
    }
  } catch (error) {
    throw explain(error);
  }
  onStep("Waiting for the network");
  return confirmTransaction(hash);
}

/** Redeems credits to pay a provider. The USDG arrives in the caller's wallet, because the provider credits whoever pays it. */
export async function redeemForProvider(vault: Address, order: { token: Address; amount: bigint; minimum: bigint; provider: ProviderId; account: Address }): Promise<Hex> {
  let hash: Hex;
  try {
    const account = await connectedAccount(order.account);
    const { request } = await simulateContract(wagmiConfig, { address: vault, abi: vaultAbi, functionName: "redeemToVendor", args: [order.token, order.amount, PROVIDERS[order.provider].payTo, order.minimum], account, chainId });
    hash = await writeContract(wagmiConfig, request);
  } catch (error) {
    throw explain(error);
  }
  return confirmTransaction(hash);
}

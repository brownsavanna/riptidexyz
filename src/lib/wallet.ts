import { erc20Abi, type Address, type Hex } from "viem";
import { getConnection, readContract, simulateContract, switchChain, waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { USDG_ADDRESS, robinhoodChain } from "@/config/network";
import { wagmiConfig } from "./chain";
import { FlowError } from "./errors";

const chainId = robinhoodChain.id;

type Cause = { code?: unknown; name?: unknown; message?: unknown; data?: { errorName?: unknown } };
function find(error: unknown, test: (item: Cause) => boolean): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { cause } = error as { cause?: unknown };
  return test(error) || (cause !== error && find(cause, test));
}

export const wasDeclined = (error: unknown) => find(error, ({ code, name }) => code === 4001 || name === "UserRejectedRequestError");

const REASONS: Record<string, string> = {
  BelowMinimum: "The price moved past your slippage limit, so the trade stopped. Check the new price and try again.",
  AmountTooSmall: "That amount is too small to trade.",
  AboveMintLimit: "That is more than the Vault allows in one trade. Enter a smaller amount.",
  AboveVaultCap: "The Vault has reached its limit for now, so it cannot create more credits.",
  EnforcedPause: "Buying is paused right now. You can still redeem your credits.",
  ERC20InsufficientBalance: "You do not have enough to do that.",
  ERC20InsufficientAllowance: "Your wallet did not allow enough USDG for this. Try again.",
  WrongState: "This rental has already moved on. Refresh the page to see where it is.",
};

/** Turns a wallet or network error into plain English. Only for failures before a request was sent. */
export function explain(error: unknown): FlowError {
  if (error instanceof FlowError) return error;
  if (wasDeclined(error)) return new FlowError("You declined the request in your wallet, so it was not sent.");
  for (const [name, message] of Object.entries(REASONS)) if (find(error, ({ data }) => data?.errorName === name)) return new FlowError(message);
  if (find(error, ({ name, message }) => name === "InsufficientFundsError" || /insufficient funds/i.test(String(message)))) {
    return new FlowError(`Your wallet needs a little ETH on ${robinhoodChain.name} to pay the network fee.`);
  }
  return new FlowError("Your wallet or the network could not start this. Check your wallet's activity, then try again.");
}

/** The connected address, once the wallet is on Robinhood Chain. */
export async function connectedAccount(expected?: Address): Promise<Address> {
  const connection = getConnection(wagmiConfig);
  if (!connection.address) throw new FlowError("Your wallet is not connected. Connect it and try again.");
  if (expected && connection.address !== expected) throw new FlowError("Your wallet switched to another account. Check it, then try again.");
  if (connection.chainId !== chainId) await switchChain(wagmiConfig, { chainId });
  return connection.address;
}

export async function confirmTransaction(hash: Hex): Promise<Hex> {
  let status: string;
  try {
    ({ status } = await waitForTransactionReceipt(wagmiConfig, { hash, chainId, timeout: 120_000 }));
  } catch {
    throw new FlowError("This was sent, but the network has not confirmed it yet. Check your wallet's activity before you try again.");
  }
  if (status !== "success") throw new FlowError("The network rejected this. Your tokens did not move, but the network fee was used.");
  return hash;
}

export const readUsdg = (account: Address) => readContract(wagmiConfig, { address: USDG_ADDRESS, abi: erc20Abi, functionName: "balanceOf", args: [account], chainId });

/** Allows `spender` to take exactly this amount of USDG, and only asks when the current allowance is too low. */
export async function allowUsdg(account: Address, spender: Address, amount: bigint, onStep: (step: string) => void): Promise<void> {
  const allowance = await readContract(wagmiConfig, { address: USDG_ADDRESS, abi: erc20Abi, functionName: "allowance", args: [account, spender], chainId });
  if (allowance >= amount) return;
  onStep("Allow USDG in your wallet");
  const { request } = await simulateContract(wagmiConfig, { address: USDG_ADDRESS, abi: erc20Abi, functionName: "approve", args: [spender, amount], account, chainId });
  await confirmTransaction(await writeContract(wagmiConfig, request));
}

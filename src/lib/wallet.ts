import { erc20Abi, type Address, type Hex } from "viem";
import { getConnection, readContract, simulateContract, switchChain, waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { USDG_ADDRESS, robinhoodChain } from "@/config/network";
import { wagmiConfig } from "./chain";
import { FlowError } from "./errors";

const chainId = robinhoodChain.id;

type Cause = { code?: unknown; name?: unknown; message?: unknown; details?: unknown; data?: { errorName?: unknown } };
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

/** Problems with the wallet itself that the person can put right, or null when it is something else. */
export function walletProblem(error: unknown): string | null {
  const coded = (...codes: number[]) => find(error, ({ code }) => typeof code === "number" && codes.includes(code));
  if (coded(4100)) return "Your wallet has not allowed this site to use that account. Press Disconnect if you see it, then connect again and choose that account in your wallet.";
  if (coded(-32002)) return "Your wallet already has a request waiting. Open your wallet, answer it, then try again.";
  if (coded(4900, 4901)) return "Your wallet has lost its connection to the network. Open it and check that it is online, then try again.";
  if (coded(4902)) return `Your wallet does not have ${robinhoodChain.name} yet. Add that network in your wallet, then try again.`;
  if (find(error, ({ message }) => /^(proposal|session|pairing|request)\b.{0,30}\bexpired/i.test(String(message)))) return "Your wallet app did not answer in time. Check its activity before you try again, in case the request went through.";
  if (coded(4200)) return "Your wallet does not support this kind of request. Update it, or use another wallet.";
  return null;
}

/** The first line of what the wallet or network said, kept short and without web addresses. Shown as plain text only. */
function said(error: unknown): string | null {
  let text: string | null = null;
  find(error, ({ details, message }) => {
    const words = typeof details === "string" && details ? details : message;
    if (typeof words === "string") text = words;
    return false;
  });
  const line = (text ?? "").split("\n")[0]!.replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim().slice(0, 160);
  return line || null;
}

/** Turns a wallet or network error into plain English. Only for failures before a request was sent. */
export function explain(error: unknown): FlowError {
  if (error instanceof FlowError) return error;
  if (wasDeclined(error)) return new FlowError("You declined the request in your wallet, so it was not sent.");
  for (const [name, message] of Object.entries(REASONS)) if (find(error, ({ data }) => data?.errorName === name)) return new FlowError(message);
  if (find(error, ({ name, message }) => name === "InsufficientFundsError" || /insufficient funds/i.test(String(message)))) {
    return new FlowError(`Your wallet needs a little ETH on ${robinhoodChain.name} to pay the network fee.`);
  }
  const problem = walletProblem(error);
  if (problem) return new FlowError(problem);
  if (find(error, ({ name }) => name === "HttpRequestError" || name === "TimeoutError")) {
    return new FlowError(`${robinhoodChain.name} did not answer. Check your internet connection and your wallet's activity, then try again.`);
  }
  const reason = said(error);
  return new FlowError(`Your wallet or the network could not start this. Check your wallet's activity, then try again.${reason ? ` The reason given was: ${reason}` : ""}`);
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

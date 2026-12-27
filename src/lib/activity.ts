import { parseEventLogs, zeroAddress, type Address, type Hex, type Log } from "viem";
import { getBlock, getBlockNumber, getPublicClient, readContract, simulateContract, writeContract } from "wagmi/actions";
import { DEPLOY_BLOCK, ESCROW_ADDRESS, VAULT_ADDRESS, robinhoodChain } from "@/config/network";
import { escrowAbi, vaultAbi } from "@/contracts/abi";
import { wagmiConfig } from "./chain";
import { confirmTransaction, connectedAccount, explain } from "./wallet";

const chainId = robinhoodChain.id;
/** The network answers at most ten million blocks at a time. */
const WINDOW = 9_999_999n;
/** How far back to look when the block the contracts were deployed in is not set. */
const LOOK_BACK_WINDOWS = 3;
const MAX_WINDOWS = 60;
const LIMIT = 60;

export const ACTIVITY_TYPES = ["mint", "redeem", "reserve", "start", "settle", "refund"] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export interface Activity {
  key: string;
  type: ActivityType;
  hash: Hex;
  /** Milliseconds. */
  at: number;
  account: Address;
  operator: Address | null;
  /** The credit token, for trades. */
  token: Address | null;
  usdg: bigint;
  credits: bigint | null;
}

async function readLogs(address: Address, enough: number): Promise<Log<bigint, number, false>[]> {
  const client = getPublicClient(wagmiConfig, { chainId });
  let to = await getBlockNumber(wagmiConfig, { chainId });
  const found: Log<bigint, number, false>[] = [];
  const windows = DEPLOY_BLOCK === null ? LOOK_BACK_WINDOWS : MAX_WINDOWS;
  for (let i = 0; i < windows && found.length < enough; i++) {
    const start = to > WINDOW ? to - WINDOW : 0n;
    const from = DEPLOY_BLOCK !== null && DEPLOY_BLOCK > start ? DEPLOY_BLOCK : start;
    if (from > to) break;
    found.unshift(...(await client.getLogs({ address, fromBlock: from, toBlock: to })));
    if (from === 0n || from === DEPLOY_BLOCK) break;
    to = from - 1n;
  }
  return found;
}

/** The latest events of the Vault and the escrow, newest first. */
export async function readActivity(): Promise<Activity[]> {
  const [vaultLogs, escrowLogs] = await Promise.all([VAULT_ADDRESS ? readLogs(VAULT_ADDRESS, LIMIT) : [], ESCROW_ADDRESS ? readLogs(ESCROW_ADDRESS, LIMIT) : []]);
  type Item = Omit<Activity, "at"> & { block: bigint; index: number };
  const items: Item[] = [];
  for (const log of parseEventLogs({ abi: vaultAbi, logs: vaultLogs })) {
    const base = { key: `${log.transactionHash}:${log.logIndex}`, hash: log.transactionHash, block: log.blockNumber, index: log.logIndex, operator: null };
    if (log.eventName === "Minted") items.push({ ...base, type: "mint", account: log.args.account, token: log.args.creditToken, usdg: log.args.usdgIn, credits: log.args.creditsOut });
    if (log.eventName === "Redeemed") items.push({ ...base, type: "redeem", account: log.args.account, token: log.args.creditToken, usdg: log.args.usdgOut, credits: log.args.creditsIn });
  }
  for (const log of parseEventLogs({ abi: escrowAbi, logs: escrowLogs })) {
    const base = { key: `${log.transactionHash}:${log.logIndex}`, hash: log.transactionHash, block: log.blockNumber, index: log.logIndex, token: null, credits: null };
    if (log.eventName === "ReservationCreated") items.push({ ...base, type: "reserve", account: log.args.renter, operator: log.args.operator, usdg: log.args.usdgAmount });
    if (log.eventName === "RentalStarted") items.push({ ...base, type: "start", account: log.args.renter, operator: log.args.operator, usdg: 0n });
    if (log.eventName === "RentalSettled") items.push({ ...base, type: "settle", account: log.args.renter, operator: log.args.operator, usdg: log.args.operatorPayout });
    if (log.eventName === "RentalRefunded") items.push({ ...base, type: "refund", account: log.args.renter, operator: log.args.operator, usdg: log.args.renterAmount });
  }
  const latest = items.sort((a, b) => (a.block === b.block ? b.index - a.index : a.block > b.block ? -1 : 1)).slice(0, LIMIT);
  const blocks = [...new Set(latest.map(({ block }) => block))];
  const times = new Map(await Promise.all(blocks.map(async (blockNumber) => [blockNumber, Number((await getBlock(wagmiConfig, { blockNumber, chainId })).timestamp) * 1_000] as const)));
  return latest.map(({ block, index: _index, ...item }) => ({ ...item, at: times.get(block) ?? 0 }));
}

export const RENTAL_STATES = ["None", "Reserved", "Active", "Ended", "Refunded"] as const;

export interface EscrowRental {
  id: Hex;
  renter: Address;
  operator: Address;
  state: (typeof RENTAL_STATES)[number];
  holdExpiry: number;
  startedAt: number;
  usdgAmount: bigint;
  operatorBond: bigint;
}

/** Every escrow rental this wallet is part of, and any USDG it can withdraw. */
export async function readEscrow(account: Address): Promise<{ rentals: EscrowRental[]; available: bigint }> {
  if (!ESCROW_ADDRESS) return { rentals: [], available: 0n };
  const address = ESCROW_ADDRESS;
  const [available, logs] = await Promise.all([
    readContract(wagmiConfig, { address, abi: escrowAbi, functionName: "available", args: [account], chainId }),
    readLogs(address, Infinity),
  ]);
  const ids = parseEventLogs({ abi: escrowAbi, logs, eventName: "ReservationCreated" }).filter(({ args }) => args.renter === account || args.operator === account).map(({ args }) => args.rentalId).reverse();
  const rentals = await Promise.all(
    ids.map(async (id) => {
      const [renter, holdExpiry, state, operator, startedAt, usdgAmount, operatorBond] = await readContract(wagmiConfig, { address, abi: escrowAbi, functionName: "rentals", args: [id], chainId });
      return { id, renter, operator, state: RENTAL_STATES[state] ?? "None", holdExpiry: Number(holdExpiry) * 1_000, startedAt: Number(startedAt) * 1_000, usdgAmount, operatorBond };
    }),
  );
  return { rentals: rentals.filter(({ renter }) => renter !== zeroAddress), available };
}

/** Sends one of the escrow's own exits from the connected wallet. */
export async function leaveEscrow(account: Address, action: { kind: "refund"; id: Hex } | { kind: "release"; id: Hex; amount: bigint } | { kind: "withdraw"; amount: bigint }): Promise<Hex> {
  let hash: Hex;
  try {
    const call = { address: ESCROW_ADDRESS!, abi: escrowAbi, account: await connectedAccount(account), chainId } as const;
    if (action.kind === "refund") {
      const { request } = await simulateContract(wagmiConfig, { ...call, functionName: "refundExpiredOrCancelled", args: [action.id] });
      hash = await writeContract(wagmiConfig, request);
    } else if (action.kind === "release") {
      const { request } = await simulateContract(wagmiConfig, { ...call, functionName: "settleRental", args: [action.id, action.amount] });
      hash = await writeContract(wagmiConfig, request);
    } else {
      const { request } = await simulateContract(wagmiConfig, { ...call, functionName: "withdraw", args: [action.amount] });
      hash = await writeContract(wagmiConfig, request);
    }
  } catch (error) {
    throw explain(error);
  }
  return confirmTransaction(hash);
}

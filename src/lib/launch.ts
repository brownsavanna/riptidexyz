import { toHex, type Address, type Hex } from "viem";
import { readContract, signTypedData, simulateContract, writeContract } from "wagmi/actions";
import { PROVIDERS, USDG_ADDRESS, VAULT_ADDRESS, robinhoodChain } from "@/config/network";
import { wagmiConfig } from "./chain";
import { FlowError } from "./errors";
import type { GpuOffer } from "./offers";
import { PaymentRequestError, readLatensRequest, readTexelRequest, texelAuthorization, texelPaymentHeader, toBase64Json, type LatensRequest, type TexelRequest } from "./payments";
import { saveRental, type SavedRental } from "./rentals";
import { creditsFor, quote, readVault, redeemForProvider } from "./vault";
import { allowUsdg, confirmTransaction, connectedAccount, explain, readUsdg } from "./wallet";

const chainId = robinhoodChain.id;

/** The parts of LATENS' escrow contract this app uses. */
export const latensEscrowAbi = [
  { type: "function", name: "lockTokenLease", stateMutability: "nonpayable", inputs: [{ name: "leaseId", type: "bytes32" }, { name: "token", type: "address" }, { name: "amount", type: "uint256" }, { name: "supplier", type: "address" }, { name: "duration", type: "uint64" }, { name: "feeBps", type: "uint16" }], outputs: [] },
  { type: "function", name: "claimExpiredLockRefund", stateMutability: "nonpayable", inputs: [{ name: "leaseId", type: "bytes32" }], outputs: [] },
  { type: "function", name: "PROVISION_TIMEOUT", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
] as const;

/** An exact price from the provider, ready to pay. */
export type LaunchQuote = { offer: GpuOffer; minutes: number; wallet: Address; amount: bigint; expiresAt: number; order: string } & ({ kind: "texel"; request: TexelRequest } | { kind: "latens"; request: LatensRequest });

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

async function post(path: string, body: string, headers: Record<string, string> = {}): Promise<{ status: number; headers: Headers; body: unknown }> {
  const answer = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body });
  return { status: answer.status, headers: answer.headers, body: await answer.json().catch(() => null) };
}

/** The provider's own words, kept short. Shown as plain text only. */
function reason(body: unknown): string {
  const error = isObject(body) ? body.error : null;
  const text = isObject(error) ? error.message : (error ?? (isObject(body) ? body.message : null));
  return typeof text === "string" && text.trim() ? text.trim().slice(0, 240) : "It gave no reason.";
}

/** Asks the provider for the exact price. Nothing is paid or reserved. */
export async function getQuote(offer: GpuOffer, minutes: number, sshKey: string, wallet: Address): Promise<LaunchQuote> {
  const { name } = PROVIDERS[offer.provider];
  const shared = { offer, minutes, wallet };
  const order = JSON.stringify(
    offer.provider === "texel"
      ? { gpu: offer.id, minutes, sshKey: sshKey.trim() }
      : { walletAddress: wallet, offerId: offer.id, gpuModel: offer.gpuModel, gpuCount: 1, durationHours: minutes / 60, paymentAsset: "USDG", maxSpendUsd: Math.ceil(offer.pricePerHourUsd * (minutes / 60) * 2 + 5), sshPublicKey: sshKey.trim() },
  );
  let answer;
  try {
    answer = await (offer.provider === "texel" ? post("/api/texel/instances", order) : post("/api/latens/execute", order, { "X-Latens-Wallet": wallet }));
  } catch {
    throw new FlowError(`${name} could not be reached. Check your connection and try again.`);
  }
  if (answer.status !== 402) throw new FlowError(`${name} could not offer this GPU. ${reason(answer.body)}`);
  try {
    if (offer.provider === "texel") {
      const request = readTexelRequest(answer.headers.get("payment-required"));
      return { ...shared, order, kind: "texel", request, amount: request.amount, expiresAt: Date.now() + 5 * 60_000 };
    }
    const request = readLatensRequest(answer.body);
    if (request.duration !== BigInt(minutes * 60)) throw new PaymentRequestError("LATENS quoted a different length of time, so nothing was paid.");
    return { ...shared, order, kind: "latens", request, amount: request.amount, expiresAt: request.expiresAt };
  } catch (error) {
    throw error instanceof PaymentRequestError ? new FlowError(error.message) : error;
  }
}

function readIds(body: unknown): { id: string; token: string } | null {
  const places = isObject(body) ? [body, body.rental, body.instance, body.lease, body.data].filter(isObject) : [];
  const text = (...keys: string[]) => places.flatMap((place) => keys.map((key) => place[key])).find((value): value is string => typeof value === "string" && /^[\w.~+/=-]{1,4000}$/.test(value)) ?? "";
  const id = text("rentalId", "rental_id", "id", "instanceId");
  return /^[\w-]{1,200}$/.test(id) ? { id, token: text("rentalAccessToken", "rental_access_token") } : null;
}

/** Redeems just enough credits to cover the price. The USDG lands in the wallet, ready for the payment that follows. */
async function redeemFirst(launch: LaunchQuote, onStep: (step: string) => void) {
  if (!VAULT_ADDRESS) throw new FlowError("Paying with credits is not open yet. Pay with USDG instead.");
  const vault = await readVault(VAULT_ADDRESS, launch.wallet);
  const credit = vault.credits[launch.offer.sku];
  const exact = creditsFor(credit, launch.amount, vault.feeBps);
  // A little extra covers a small price move. Whatever is left over stays in the wallet as USDG.
  const amount = exact + exact / 200n;
  const spend = amount <= credit.balance ? amount : exact;
  if (spend > credit.balance) throw new FlowError(`You do not have enough ${launch.offer.sku}. Buy more, or pay with USDG.`);
  if (quote(credit, "sell", spend, vault.feeBps).out < launch.amount) throw new FlowError("The price moved. Get a new price and try again.");
  onStep("Redeem your credits in your wallet");
  await redeemForProvider(VAULT_ADDRESS, { token: credit.token, amount: spend, minimum: launch.amount, provider: launch.offer.provider, account: launch.wallet });
}

/** Checked again right before paying, because approving in a wallet can take longer than the price is held. */
export function checkStillHeld({ expiresAt }: Pick<LaunchQuote, "expiresAt">) {
  if (Date.now() > expiresAt - 15_000) throw new FlowError("That price has expired, so this payment was not sent. Get a new price and try again.");
}

/** Pays from the connected wallet and starts the GPU. Every request names the exact amount and where it goes. */
export async function payAndLaunch(launch: LaunchQuote, options: { withCredits: boolean; onRedeemed: () => void; onStep: (step: string) => void }): Promise<SavedRental> {
  const { onStep } = options;
  checkStillHeld(launch);
  let account: Address;
  try {
    account = await connectedAccount(launch.wallet);
  } catch (error) {
    throw explain(error);
  }
  if (options.withCredits) {
    await redeemFirst(launch, onStep);
    options.onRedeemed();
  }
  if ((await readUsdg(account).catch(() => launch.amount)) < launch.amount) throw new FlowError("You do not have enough USDG for this. Nothing was paid.");
  return launch.kind === "texel" ? payTexel(launch, launch.request, account, onStep) : payLatens(launch, launch.request, account, onStep);
}

const newRental = (launch: LaunchQuote): SavedRental => ({
  key: crypto.randomUUID(),
  wallet: launch.wallet,
  provider: launch.offer.provider,
  sku: launch.offer.sku,
  gpuModel: launch.offer.gpuModel,
  minutes: launch.minutes,
  paid: String(launch.amount),
  createdAt: Date.now(),
  id: "",
  token: "",
});

async function payTexel(launch: LaunchQuote, request: TexelRequest, account: Address, onStep: (step: string) => void): Promise<SavedRental> {
  onStep("Sign the payment in your wallet");
  const typed = texelAuthorization(request, account, toHex(crypto.getRandomValues(new Uint8Array(32))), Math.floor(Date.now() / 1_000));
  let signature: Hex;
  try {
    signature = await signTypedData(wagmiConfig, { ...typed, account });
  } catch (error) {
    throw explain(error);
  }
  onStep("Starting your GPU. This can take a minute");
  const unclear = `Texel did not give a clear answer, so your payment of ${Number(launch.amount) / 1e6} USDG may have gone through. Check your wallet's USDG and texel.run before you try again.`;
  let answer;
  try {
    answer = await post("/api/texel/instances", launch.order, { "PAYMENT-SIGNATURE": texelPaymentHeader(request, typed.message, signature) });
  } catch {
    throw new FlowError(unclear);
  }
  if (answer.status === 503) throw new FlowError("That GPU was just taken, so nothing was paid. Choose another one.");
  if (answer.status >= 400 && answer.status < 500) throw new FlowError(`Texel did not accept this, so the GPU was not started. ${reason(answer.body)}`);
  const ids = answer.status < 300 ? readIds(answer.body) : null;
  if (!ids) throw new FlowError(unclear);
  const rental = { ...newRental(launch), ...ids };
  if (!saveRental(rental)) throw new FlowError(`Your GPU is starting, but this browser would not save it. Write down its id now: ${ids.id}`);
  return rental;
}

async function payLatens(launch: LaunchQuote, request: LatensRequest, account: Address, onStep: (step: string) => void): Promise<SavedRental> {
  const escrow = PROVIDERS.latens.payTo;
  let hash: Hex;
  try {
    await allowUsdg(account, escrow, request.amount, onStep);
    checkStillHeld(launch);
    onStep("Confirm the payment in your wallet");
    const { request: call } = await simulateContract(wagmiConfig, {
      address: escrow,
      abi: latensEscrowAbi,
      functionName: "lockTokenLease",
      args: [request.leaseId, USDG_ADDRESS, request.amount, request.supplier, request.duration, request.feeBps],
      account,
      chainId,
    });
    hash = await writeContract(wagmiConfig, call);
  } catch (error) {
    throw explain(error);
  }
  // Saved before anything else can go wrong, so a closed tab or a lost answer never loses track of the payment.
  const rental = { ...newRental(launch), payment: { hash, leaseId: request.leaseId, quoteId: request.quoteId, order: launch.order } };
  const stored = saveRental(rental);
  onStep("Waiting for the network");
  await confirmTransaction(hash);
  onStep("Starting your GPU. This can take a minute");
  const done = await finishLatens(rental);
  if (!stored) throw new FlowError(`Your GPU is starting, but this browser would not save it. Write down its id now: ${done.id}`);
  return done;
}

/** Shows LATENS the payment and collects the rental. Safe to repeat, because it never pays again. */
export async function finishLatens(rental: SavedRental): Promise<SavedRental> {
  const { payment } = rental;
  if (!payment) throw new FlowError("There is no payment to finish.");
  const later = "Your payment is safe in LATENS' escrow. Open My GPUs to try again, or to get it back if no GPU arrives within 30 minutes.";
  let answer;
  try {
    answer = await post("/api/latens/execute", payment.order, { "X-Latens-Wallet": rental.wallet, "X-Payment": toBase64Json({ quoteId: payment.quoteId, txHash: payment.hash }) });
  } catch {
    throw new FlowError(`LATENS could not be reached. ${later}`);
  }
  const ids = answer.status < 300 ? readIds(answer.body) : null;
  if (!ids) throw new FlowError(`LATENS has not started this GPU. ${reason(answer.body)} ${later}`);
  const done = { ...rental, ...ids };
  saveRental(done);
  return done;
}

/** Takes the whole payment back from LATENS' escrow. Its contract allows this once a GPU has not arrived in time. */
export async function refundLatens(rental: SavedRental): Promise<SavedRental> {
  const { payment } = rental;
  if (!payment) throw new FlowError("There is no payment to return.");
  let hash: Hex;
  try {
    const account = await connectedAccount(rental.wallet);
    const { request } = await simulateContract(wagmiConfig, { address: PROVIDERS.latens.payTo, abi: latensEscrowAbi, functionName: "claimExpiredLockRefund", args: [payment.leaseId], account, chainId });
    hash = await writeContract(wagmiConfig, request);
  } catch (error) {
    const known = explain(error);
    throw /could not start this/.test(known.message) ? new FlowError("LATENS' escrow will not return this yet. That is allowed 30 minutes after you paid, if the GPU was not delivered.") : known;
  }
  await confirmTransaction(hash);
  const done = { ...rental, refund: hash };
  saveRental(done);
  return done;
}

export const readProvisionTimeout = () => readContract(wagmiConfig, { address: PROVIDERS.latens.payTo, abi: latensEscrowAbi, functionName: "PROVISION_TIMEOUT", chainId });

export interface RentalStatus {
  /** The provider's own word for it. */
  state: string;
  ssh: string | null;
  secondsLeft: number | null;
  jupyter: { port: string; token: string } | null;
}

/** Reads where a rental is from the provider's answer. Anything unexpected is left out, never guessed. */
export function readStatus(body: unknown): RentalStatus {
  const places = isObject(body) ? [body, body.rental, body.instance, body.data, body.connection, body.access].filter(isObject) : [];
  const pick = (...keys: string[]) => places.flatMap((place) => keys.map((key) => place[key])).find((value) => value !== undefined && value !== null && value !== "");
  const word = (value: unknown) => (typeof value === "string" || typeof value === "number" ? String(value) : "");
  const ssh = pick("ssh", "sshCommand", "ssh_command");
  const at = isObject(ssh) ? ssh : {};
  const host = word(at.host ?? pick("sshHost", "ssh_host"));
  const port = word(at.port ?? pick("sshPort", "ssh_port"));
  const user = word(at.user ?? at.username ?? pick("sshUser", "ssh_user")) || "root";
  const built = /^[\w.:-]+$/.test(host) && /^\d{1,5}$/.test(port) && /^[\w-]+$/.test(user) ? `ssh ${user}@${host} -p ${port}` : null;
  const written = typeof ssh === "string" && /^ssh [\w@.: -]+$/.test(ssh) ? ssh : null;
  const jupyter = pick("jupyter");
  const token = isObject(jupyter) ? word(jupyter.token) : "";
  const jupyterPort = isObject(jupyter) ? word(jupyter.port) : "";
  const ends = pick("leaseExpiresAt", "lease_expires_at", "expiresAt");
  const seconds = pick("creditsLastSeconds");
  const until = typeof ends === "string" ? (Date.parse(ends) - Date.now()) / 1_000 : NaN;
  return {
    state: word(pick("status", "state")).slice(0, 40) || "unknown",
    ssh: written ?? built,
    secondsLeft: typeof seconds === "number" ? Math.max(0, seconds) : Number.isNaN(until) ? null : Math.max(0, until),
    jupyter: /^\d{1,5}$/.test(jupyterPort) && token ? { port: jupyterPort, token } : null,
  };
}

export async function fetchStatus(rental: SavedRental): Promise<RentalStatus> {
  const path = rental.provider === "texel" ? `/api/texel/instances/${rental.id}` : `/api/latens/rentals/${rental.id}`;
  const answer = await fetch(path, { headers: rental.token ? { "X-Latens-Rental-Token": rental.token } : {} });
  const body: unknown = await answer.json().catch(() => null);
  if (!answer.ok) throw new FlowError(`${PROVIDERS[rental.provider].name} could not show this rental. ${reason(body)}`);
  return readStatus(body);
}

/** Ends a Texel rental. Time that was paid for but not used stays with the wallet as Texel credits. */
export async function endTexel(rental: SavedRental): Promise<void> {
  let answer;
  try {
    answer = await post(`/api/texel/instances/${rental.id}/terminate`, "{}");
  } catch {
    throw new FlowError("Texel could not be reached, so the GPU may still be running. Try again.");
  }
  if (answer.status >= 300) throw new FlowError(`Texel did not end this rental. ${reason(answer.body)}`);
}

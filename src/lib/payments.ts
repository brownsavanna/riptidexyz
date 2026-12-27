import { getAddress, isAddressEqual, isAddress, type Address, type Hex } from "viem";
import { PROVIDERS, USDG_ADDRESS, robinhoodChain } from "@/config/network";

/**
 * Reads the payment requests of Texel and LATENS. Everything that decides where money goes is checked against the fixed
 * addresses in the network settings, so a changed or tampered answer is refused instead of paid.
 */
export class PaymentRequestError extends Error {}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const same = (value: unknown, expected: Address) => typeof value === "string" && isAddress(value, { strict: false }) && isAddressEqual(getAddress(value.toLowerCase()), expected);
const isUnits = (value: unknown): value is string => typeof value === "string" && /^[1-9]\d{0,14}$/.test(value);

export const toBase64Json = (value: object) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value))));
export function fromBase64Json(text: string): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(text), (char) => char.charCodeAt(0))));
  } catch {
    return null;
  }
}

export interface TexelRequest {
  /** USDG in base units. */
  amount: bigint;
  seconds: number;
  accepted: Json;
  resource: unknown;
}

/** Reads Texel's PAYMENT-REQUIRED header, which is x402 version 2. */
export function readTexelRequest(header: string | null): TexelRequest {
  const body = header ? fromBase64Json(header) : null;
  const accepted = isObject(body) && body.x402Version === 2 && Array.isArray(body.accepts)
    ? body.accepts.find((option: unknown) => isObject(option) && option.scheme === "exact" && option.network === `eip155:${robinhoodChain.id}`)
    : undefined;
  if (!isObject(body) || !isObject(accepted) || !same(accepted.asset, USDG_ADDRESS) || !same(accepted.payTo, PROVIDERS.texel.payTo) || !isUnits(accepted.amount)) {
    throw new PaymentRequestError("Texel's payment request does not match what we expect, so nothing was paid.");
  }
  const seconds = typeof accepted.maxTimeoutSeconds === "number" && accepted.maxTimeoutSeconds > 0 ? Math.min(accepted.maxTimeoutSeconds, 300) : 120;
  return { amount: BigInt(accepted.amount), seconds, accepted, resource: body.resource };
}

const AUTHORIZATION = {
  TransferWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ],
} as const;

/** What the wallet signs to pay Texel (EIP-3009). It moves exactly this amount, to this address, before it expires. */
export function texelAuthorization(request: TexelRequest, from: Address, nonce: Hex, nowSeconds: number) {
  const authorization = { from, to: PROVIDERS.texel.payTo, value: request.amount, validAfter: 0n, validBefore: BigInt(nowSeconds + request.seconds), nonce };
  return {
    domain: { name: "Global Dollar", version: "1", chainId: robinhoodChain.id, verifyingContract: USDG_ADDRESS },
    types: AUTHORIZATION,
    primaryType: "TransferWithAuthorization" as const,
    message: authorization,
  };
}

/** The PAYMENT-SIGNATURE header that goes with a signed authorization. */
export function texelPaymentHeader(request: TexelRequest, message: ReturnType<typeof texelAuthorization>["message"], signature: Hex): string {
  const authorization = { ...message, value: String(message.value), validAfter: String(message.validAfter), validBefore: String(message.validBefore) };
  return toBase64Json({ x402Version: 2, payload: { authorization, signature }, resource: request.resource, accepted: request.accepted });
}

export interface LatensRequest {
  amount: bigint;
  quoteId: string;
  leaseId: Hex;
  supplier: Address;
  duration: bigint;
  feeBps: number;
  expiresAt: number;
}

/** Reads the body of LATENS' 402 answer and picks the option that locks the payment in its escrow contract. */
export function readLatensRequest(body: unknown): LatensRequest {
  const accepts = isObject(body) && Array.isArray(body.accepts) ? body.accepts : [];
  const option = accepts.find((item: unknown) => isObject(item) && item.scheme === "latens-escrow-lock");
  const expiresAt = isObject(option) ? Date.parse(String(option.expiresAt)) : NaN;
  if (
    !isObject(option) ||
    option.chainId !== robinhoodChain.id ||
    !same(option.escrowContract, PROVIDERS.latens.payTo) ||
    !same(option.tokenAddress, USDG_ADDRESS) ||
    !isUnits(option.maxAmountRequired) ||
    typeof option.quoteId !== "string" ||
    !/^0x[0-9a-f]{64}$/i.test(String(option.leaseId)) ||
    !isAddress(String(option.supplier), { strict: false }) ||
    !Number.isInteger(option.durationSeconds) ||
    !Number.isInteger(option.feeBps) ||
    Number.isNaN(expiresAt)
  ) {
    throw new PaymentRequestError("LATENS' payment request does not match what we expect, so nothing was paid.");
  }
  return {
    amount: BigInt(option.maxAmountRequired),
    quoteId: option.quoteId,
    leaseId: option.leaseId as Hex,
    supplier: getAddress(String(option.supplier).toLowerCase()),
    duration: BigInt(option.durationSeconds as number),
    feeBps: option.feeBps as number,
    expiresAt,
  };
}

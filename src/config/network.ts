import { defineChain, getAddress, isAddress, zeroAddress, type Address } from "viem";

/** Checked against the network itself: the RPC answers chain ID 4663, and USDG answers "Global Dollar" with 6 decimals. */
export const robinhoodChain = defineChain({
  id: 4663,
  name: "Robinhood Chain",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.mainnet.chain.robinhood.com"] } },
  blockExplorers: { default: { name: "Blockscout", url: "https://robinhoodchain.blockscout.com" } },
});

export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL?.trim() || robinhoodChain.rpcUrls.default.http[0];

/** A wrong address here could cost someone money, so a bad value stops the build instead of being ignored. */
export function readAddress(name: string, value: string | undefined): Address | null {
  const text = value?.trim();
  if (!text) return null;
  if (!isAddress(text) || text === zeroAddress) throw new Error(`${name} must be a contract address on ${robinhoodChain.name}.`);
  return getAddress(text);
}

export const USDG_ADDRESS = readAddress("NEXT_PUBLIC_USDG_ADDRESS", process.env.NEXT_PUBLIC_USDG_ADDRESS) ?? "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
/** Null until the contract is deployed and its address is set. */
export const VAULT_ADDRESS = readAddress("NEXT_PUBLIC_VAULT_ADDRESS", process.env.NEXT_PUBLIC_VAULT_ADDRESS);
export const ESCROW_ADDRESS = readAddress("NEXT_PUBLIC_ESCROW_ADDRESS", process.env.NEXT_PUBLIC_ESCROW_ADDRESS);
/** Optional. The block the contracts were deployed in, so the activity list knows how far back to look. */
export const DEPLOY_BLOCK = /^\d+$/.test(process.env.NEXT_PUBLIC_DEPLOY_BLOCK?.trim() ?? "") ? BigInt(process.env.NEXT_PUBLIC_DEPLOY_BLOCK!.trim()) : null;

export type ProviderId = "texel" | "latens";
export const PROVIDERS = {
  /** Texel's credits contract. It credits the wallet that signs a payment to it. */
  texel: { name: "Texel", payTo: "0x0F9Ca8534Fe3E2282d3E483861319381219445f0", site: "https://texel.run" },
  /** LATENS' compute escrow. It holds a payment until the GPU is delivered. */
  latens: { name: "LATENS", payTo: "0x4a1E1fa45ad73CFD51850cEE668C80FdD68E6a81", site: "https://latens.trade" },
} as const satisfies Record<ProviderId, { name: string; payTo: Address; site: string }>;

export const explorerTx = (hash: string) => `${robinhoodChain.blockExplorers.default.url}/tx/${hash}`;
export const explorerAddress = (address: string) => `${robinhoodChain.blockExplorers.default.url}/address/${address}`;

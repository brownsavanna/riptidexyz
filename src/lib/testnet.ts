import { defineChain } from "viem";

/** Values from https://docs.robinhood.com/chain/connecting. Mainnet (4663) is deliberately not defined. */
export const robinhoodTestnetChain = defineChain({
  id: 46_630,
  name: "Robinhood Chain Testnet",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.testnet.chain.robinhood.com"] } },
  blockExplorers: { default: { name: "Testnet Explorer", url: "https://explorer.testnet.chain.robinhood.com" } },
  testnet: true,
});

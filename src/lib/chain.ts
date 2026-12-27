import { createConfig, http, injected } from "wagmi";
import { robinhoodTestnetChain } from "./testnet";

const rpcUrl = process.env.NEXT_PUBLIC_TESTNET_RPC_URL || robinhoodTestnetChain.rpcUrls.default.http[0];

/** The testnet is the only configured network, so the app has no path to mainnet. */
export const wagmiConfig = createConfig({
  chains: [robinhoodTestnetChain],
  connectors: [injected()],
  transports: { [robinhoodTestnetChain.id]: http(rpcUrl) },
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}

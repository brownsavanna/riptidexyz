import { createConfig, http, injected } from "wagmi";
import { robinhoodTestnetChain } from "./testnet";

const rpcUrl = process.env.NEXT_PUBLIC_TESTNET_RPC_URL || robinhoodTestnetChain.rpcUrls.default.http[0];

/** The testnet is the only configured network, so the app has no path to mainnet. Installed wallets announce themselves. */
export const wagmiConfig = createConfig({
  chains: [robinhoodTestnetChain],
  connectors: [injected()],
  transports: { [robinhoodTestnetChain.id]: http(rpcUrl) },
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}

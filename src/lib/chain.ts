import { createConfig, http, injected } from "wagmi";
import { RPC_URL, robinhoodChain } from "@/config/network";

/** Robinhood Chain is the only configured network. Installed wallets announce themselves. */
export const wagmiConfig = createConfig({
  chains: [robinhoodChain],
  connectors: [injected()],
  transports: { [robinhoodChain.id]: http(RPC_URL) },
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}

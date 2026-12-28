/** WalletConnect's public ID for this website. Visitors can see it, and it gives no access to anything. */
export function readProjectId(value: string | undefined): string | null {
  const text = value?.trim();
  if (!text) return null;
  if (!/^[0-9a-f]{32}$/i.test(text)) throw new Error("NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID must be the 32-character Project ID from dashboard.walletconnect.com.");
  return text;
}

/** Null until it is set. The site then offers only wallets in the browser and the wallet apps' own browsers. */
export const PROJECT_ID = readProjectId(process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID);

export interface PhoneWallet {
  name: string;
  /** Kept in this project, so nothing is loaded from another site to show it. */
  icon: string;
  /** The address that opens the app, as listed in WalletConnect's public wallet directory. */
  app: string;
}

export const PHONE_WALLETS: readonly PhoneWallet[] = [
  { name: "MetaMask", icon: "/wallets/metamask.png", app: "metamask://" },
  { name: "Trust Wallet", icon: "/wallets/trust.png", app: "trust://" },
  { name: "Robinhood Wallet", icon: "/wallets/robinhood.png", app: "robinhood-wallet://" },
  { name: "OKX Wallet", icon: "/wallets/okx.png", app: "okxwallet://main" },
  { name: "Bitget Wallet", icon: "/wallets/bitget.png", app: "bitkeep://" },
  { name: "Binance Wallet", icon: "/wallets/binance.png", app: "bnc://app.binance.com/cedefi/" },
];

/** Opens the wallet app on its connect screen. */
export const appLink = (app: string, uri: string) => `${app.endsWith("/") ? app : `${app}/`}wc?uri=${encodeURIComponent(uri)}`;

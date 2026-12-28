"use client";

import { useSyncExternalStore } from "react";
import type { Connector } from "wagmi";
import { walletConnect } from "wagmi/connectors";
import { PROJECT_ID, type PhoneWallet } from "@/config/phoneWallets";
import { SITE } from "@/config/site";
import { wagmiConfig } from "./chain";
import { FlowError } from "./errors";

/** The connector id wagmi remembers after a phone wallet was connected. */
export const PHONE_CONNECTOR_ID = "walletConnect";
/** WalletConnect reads this to open the right app again when a payment needs approval. */
const LAST_APP = "WALLETCONNECT_DEEPLINK_CHOICE";
const CODE_TIMEOUT_MS = 25_000;

let connector: Connector | null = null;

/** Made only when someone uses a phone wallet, so other visitors never contact WalletConnect. */
export function phoneConnector(): Connector {
  if (!PROJECT_ID) throw new FlowError("Phone wallets are not set up on this website yet.");
  const { origin } = window.location;
  connector ??= wagmiConfig._internal.connectors.setup(
    walletConnect({
      projectId: PROJECT_ID,
      showQrModal: false,
      telemetryEnabled: false,
      metadata: { name: SITE.wordmark, description: "GPU credits and rentals", url: origin, icons: [`${origin}/icon.png`] },
    }),
  );
  return connector;
}

let code: string | null = null;
let attempt: Promise<void> | null = null;
const listeners = new Set<() => void>();
const setCode = (next: string | null) => {
  code = next;
  listeners.forEach((notify) => notify());
};

/** The one-time address a phone wallet scans or opens, or null while there is none. */
export const usePairingCode = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => code,
    () => null,
  );

async function waitForPhone(connect: (connector: Connector) => Promise<void>): Promise<void> {
  const phone = phoneConnector();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const onMessage = ({ type, data }: { type: string; data?: unknown }) => {
    if (type !== "display_uri" || typeof data !== "string") return;
    clearTimeout(timer);
    setCode(data);
  };
  phone.emitter.on("message", onMessage);
  try {
    const silence = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new FlowError("WalletConnect did not answer. Check your internet connection, then try again.")), CODE_TIMEOUT_MS);
    });
    await Promise.race([connect(phone), silence]);
  } finally {
    clearTimeout(timer);
    phone.emitter.off("message", onMessage);
    setCode(null);
  }
}

/** Starts one connection, or joins the one already waiting: the same code works with every wallet app. */
export function connectPhone(connect: (connector: Connector) => Promise<void>): Promise<void> {
  attempt ??= waitForPhone(connect).finally(() => {
    attempt = null;
  });
  return attempt;
}

/** Remembers which app to open for approvals. Only used on the phone itself, where the app and the page are on one device. */
export function rememberApp(wallet: PhoneWallet | null): void {
  try {
    if (wallet) localStorage.setItem(LAST_APP, JSON.stringify({ href: wallet.app, name: wallet.name }));
    else localStorage.removeItem(LAST_APP);
  } catch {
    // Without storage the person opens their wallet app by hand.
  }
}

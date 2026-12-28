"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Connector } from "wagmi";
import { connect, disconnect, getConnections, getConnectors, reconnect, watchConnectors } from "wagmi/actions";
import { LEGAL_OPEN } from "@/config/legal";
import { robinhoodChain } from "@/config/network";
import { PROJECT_ID } from "@/config/phoneWallets";
import { wagmiConfig } from "@/lib/chain";
import { FlowError } from "@/lib/errors";
import { PHONE_CONNECTOR_ID, phoneConnector } from "@/lib/phoneWallet";
import { useAction } from "@/lib/store";
import { walletProblem, wasDeclined } from "@/lib/wallet";
import { PhoneWallets } from "./PhoneWallets";
import { LegalLinks } from "./prose";
import { ActionNotice, BusyLabel, Modal } from "./ui";
import { useWalletAddress } from "./useVault";

const AuthContext = createContext<{ openWallet: () => void; signOut: () => Promise<void> } | null>(null);

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth must be used inside AuthProvider");
  return { ...auth, address: useWalletAddress() };
}

async function disconnectWallets() {
  await Promise.all(getConnections(wagmiConfig).map(({ connector }) => disconnect(wagmiConfig, { connector })));
}

export const shortAddress = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;

async function connectWallet(connector: Connector): Promise<void> {
  try {
    await disconnectWallets();
    const { accounts, chainId } = await connect(wagmiConfig, { connector, chainId: robinhoodChain.id });
    const address = accounts[0];
    // Some wallets connect but stay on another network, so this is checked instead of assumed.
    if (!address || chainId !== robinhoodChain.id) {
      await disconnectWallets();
      throw new FlowError(`Your wallet did not switch to ${robinhoodChain.name}. Add or choose that network in your wallet, then try again.`);
    }
  } catch (error) {
    if (error instanceof FlowError) throw error;
    if (wasDeclined(error)) throw new FlowError("You declined the request in your wallet, so nothing was connected.");
    throw new FlowError(walletProblem(error) ?? `Your wallet could not connect to ${robinhoodChain.name}. Unlock it, then try again.`);
  }
}

/** Connects again after a page refresh, but only a wallet that was connected here before. */
function useReconnect() {
  useEffect(() => {
    const again = async () => {
      const recent = await wagmiConfig.storage?.getItem("recentConnectorId");
      if (recent !== PHONE_CONNECTOR_ID) return recent ? reconnect(wagmiConfig) : null;
      return PROJECT_ID ? reconnect(wagmiConfig, { connectors: [phoneConnector()] }) : null;
    };
    void again().catch(() => undefined);
  }, []);
}

const NO_CONNECTORS: readonly Connector[] = [];

/** Named wallets that announced themselves, or the browser's one unnamed wallet, or none. */
function useWallets(): readonly Connector[] {
  const all = useSyncExternalStore(
    (listener) => watchConnectors(wagmiConfig, { onChange: listener }),
    () => getConnectors(wagmiConfig),
    () => NO_CONNECTORS,
  );
  const named = all.filter(({ id }) => id !== "injected");
  if (named.length > 0) return named;
  return typeof window !== "undefined" && "ethereum" in window ? all : NO_CONNECTORS;
}

const isPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

/** The other way on a phone: open the page inside the wallet app, where connecting works as it does with an extension. */
function WalletAppBrowser() {
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const page = `${window.location.host}${window.location.pathname}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`https://${page}`);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  };
  return (
    <div className="grid gap-3">
      {!PROJECT_ID && <p className="font-bold">No wallet was found in this browser.</p>}
      <p className="text-muted">Open this page inside your wallet app, then press Connect Wallet again there.</p>
      {/* Format from https://docs.metamask.io, "Use deeplinks". */}
      <a href={`https://link.metamask.io/dapp/${page}`} className="btn btn-dark min-h-12 w-full">Open in MetaMask</a>
      <button type="button" className="btn btn-quiet w-full" onClick={() => void copy()}>{copied === "yes" ? "Link copied" : "Copy link for another wallet"}</button>
      <p role="status" className="text-sm text-muted">
        {copied === "yes" ? "Paste it into the browser inside your wallet app." : copied === "failed" ? <>Type this into the browser inside your wallet app: <span className="font-semibold break-all text-ink select-all">{page}</span></> : "Another wallet app works too, if it has its own browser and lets you add a network."}
      </p>
    </div>
  );
}

function WalletForm({ onDone }: { onDone: () => void }) {
  const { status, busy, run } = useAction();
  const [active, setActive] = useState("");
  const wallets = useWallets();
  const onPhone = isPhone();
  // Inside a wallet app's own browser its wallet is already here, so nothing else is offered.
  const showPhones = PROJECT_ID !== null && !busy && !(onPhone && wallets.length > 0);
  const choose = (connector: Connector) => {
    if (busy) return;
    setActive(connector.uid);
    void run(async () => {
      await connectWallet(connector);
      onDone();
      return "Your wallet is connected.";
    });
  };
  return (
    <div className="grid gap-4">
      {wallets.length > 0 ? (
        <>
          <p className="text-muted">Choose a wallet. It will ask you to share your public address and switch to {robinhoodChain.name}.</p>
          <div className="grid gap-2">
            {wallets.map((wallet) => (
              <button key={wallet.uid} type="button" className="btn btn-quiet w-full !justify-start" disabled={busy} onClick={() => choose(wallet)}>
                <BusyLabel busy={busy && active === wallet.uid} working="Check your wallet">
                  {/* Only images built into the wallet's own announcement are shown, so nothing is loaded from another site. */}
                  {wallet.icon?.trim().startsWith("data:image/") && <img src={wallet.icon.trim()} alt="" className="size-6 rounded" />}
                  {wallet.id === "injected" ? "Browser wallet" : wallet.name}
                </BusyLabel>
              </button>
            ))}
          </div>
        </>
      ) : PROJECT_ID ? null : onPhone ? (
        <WalletAppBrowser />
      ) : (
        <div role="status" className="grid gap-2 rounded-2xl bg-sunken p-4">
          <p className="font-bold">No wallet was found in this browser.</p>
          <p className="text-muted">Install a wallet extension such as MetaMask, then refresh this page.</p>
        </div>
      )}
      <ActionNotice status={status} />
      {showPhones && (
        <section aria-labelledby="phone-wallets" className={`grid gap-3 ${wallets.length > 0 ? "border-t border-line pt-4" : ""}`}>
          <h3 id="phone-wallets" className="font-bold">{onPhone ? "Choose your wallet app" : "Use a wallet on your phone"}</h3>
          <PhoneWallets onPhone={onPhone} connect={connectWallet} onDone={onDone} />
          {onPhone && (
            <details>
              <summary className="min-h-11 cursor-pointer content-center font-semibold">Not working? Try another way</summary>
              <WalletAppBrowser />
            </details>
          )}
        </section>
      )}
      <p className="text-sm text-muted">Connecting only shares your public address. Every payment is shown to you first, and only your wallet can approve it.</p>
      {LEGAL_OPEN && (
        <div className="text-sm text-muted">
          <p>By connecting, you accept the Terms.</p>
          <LegalLinks onNavigate={onDone} />
        </div>
      )}
    </div>
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const openWallet = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  useReconnect();
  const signOut = useCallback(async () => {
    await disconnectWallets().catch(() => undefined);
    await Promise.resolve(wagmiConfig.storage?.removeItem("recentConnectorId")).catch(() => undefined);
  }, []);
  const value = useMemo(() => ({ openWallet, signOut }), [openWallet, signOut]);
  return (
    <AuthContext value={value}>
      {children}
      <Modal open={open} title="Connect Wallet" onClose={close}>
        <WalletForm onDone={close} />
      </Modal>
    </AuthContext>
  );
}

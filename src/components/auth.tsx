"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import type { Connector } from "wagmi";
import { connect, disconnect, getConnections, getConnectors, reconnect, watchConnection, watchConnectors } from "wagmi/actions";
import { DEMO_TIMING, SAMPLE_ACCOUNT_LABEL } from "@/data/mockData";
import { wagmiConfig } from "@/lib/chain";
import { FlowError } from "@/lib/engine";
import { getSession, setSession, useAction, useSession, wait, type SignInMethod } from "@/lib/store";
import { robinhoodTestnetChain } from "@/lib/testnet";
import { VAULT_ADDRESS, wasDeclined } from "@/lib/vault";
import { ActionNotice, BusyLabel, Modal } from "./ui";

const AuthContext = createContext<{ openSignIn: () => void; openWallet: () => void; signOut: () => Promise<void> } | null>(null);

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth must be used inside AuthProvider");
  return { ...auth, session: useSession() };
}

async function disconnectWallets() {
  await Promise.all(getConnections(wagmiConfig).map(({ connector }) => disconnect(wagmiConfig, { connector })));
}

const shortAddress = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;

async function connectWallet(connector: Connector): Promise<string> {
  try {
    await disconnectWallets();
    const { accounts, chainId } = await connect(wagmiConfig, { connector, chainId: robinhoodTestnetChain.id });
    const address = accounts[0];
    // Some wallets connect but stay on another network, so this is checked instead of assumed.
    if (!address || chainId !== robinhoodTestnetChain.id) {
      await disconnectWallets();
      throw new FlowError(`Your wallet did not switch to ${robinhoodTestnetChain.name}. Add or choose that network in your wallet, then try again.`);
    }
    return shortAddress(address);
  } catch (error) {
    if (error instanceof FlowError) throw error;
    if (wasDeclined(error)) throw new FlowError("You declined the request in your wallet, so nothing was connected.");
    throw new FlowError(`Your wallet could not connect to ${robinhoodTestnetChain.name}. Unlock it, then try again.`);
  }
}

/** Keeps the signed-in wallet in step with the extension: another account, a disconnect, or a page refresh. */
function useWalletSync() {
  useEffect(() => {
    let settled = false;
    const usingWallet = () => getSession()?.method === "wallet";
    const stop = watchConnection(wagmiConfig, {
      onChange: ({ status, address }) => {
        if (!usingWallet()) return;
        if (status === "connected" && address) setSession({ method: "wallet", label: shortAddress(address) });
        else if (settled && status === "disconnected") setSession(null);
      },
    });
    const restore = usingWallet() ? reconnect(wagmiConfig).catch(() => []) : Promise.resolve([]);
    void restore.then(() => {
      settled = true;
      if (usingWallet() && getConnections(wagmiConfig).length === 0) setSession(null);
    });
    return stop;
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

/** Phone browsers have no wallet extensions, so the page has to be opened inside the wallet app, where connecting works as usual. */
function PhoneWallets() {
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
      <div role="status" className="grid gap-2 rounded-2xl bg-sunken p-4">
        <p className="font-bold">No wallet was found in this browser.</p>
        <p className="text-muted">On a phone, wallets connect inside their own app. Open this page there, then press Connect Wallet again.</p>
      </div>
      {/* Format from https://docs.metamask.io, "Use deeplinks". */}
      <a href={`https://link.metamask.io/dapp/${page}`} className="btn btn-dark min-h-12 w-full">Open in MetaMask</a>
      <button type="button" className="btn btn-quiet w-full" onClick={() => void copy()}>{copied === "yes" ? "Link copied" : "Copy link for another wallet"}</button>
      <p role="status" className="text-sm text-muted">
        {copied === "yes" ? "Paste it into the browser inside your wallet app." : copied === "failed" ? <>Type this into the browser inside your wallet app: <span className="font-semibold break-all text-ink select-all">{page}</span></> : "Another wallet app works too, if it has its own browser and lets you add a network."}
      </p>
    </div>
  );
}

function WalletForm({ onDone, onOtherWays }: { onDone: () => void; onOtherWays: () => void }) {
  const { status, busy, run } = useAction();
  const [active, setActive] = useState("");
  const wallets = useWallets();
  const choose = (connector: Connector) => {
    if (busy) return;
    setActive(connector.uid);
    void run(async () => {
      const label = await connectWallet(connector);
      setSession({ method: "wallet", label });
      onDone();
      return "Your wallet is connected.";
    });
  };
  return (
    <div className="grid gap-4">
      {wallets.length > 0 ? (
        <>
          <p className="text-muted">Choose a wallet. It will ask you to share your public address and switch to {robinhoodTestnetChain.name}.</p>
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
      ) : isPhone() ? (
        <PhoneWallets />
      ) : (
        <div role="status" className="grid gap-2 rounded-2xl bg-sunken p-4">
          <p className="font-bold">No wallet was found in this browser.</p>
          <p className="text-muted">Install a wallet extension such as MetaMask, then refresh this page.</p>
        </div>
      )}
      <ActionNotice status={status} />
      <p className="text-sm text-muted">{VAULT_ADDRESS
          ? "Your wallet is only asked to approve what you start on the Trade page. It uses test money with no value."
          : "This prototype never asks your wallet to send or approve anything. You will see sample balances, not your own."}</p>
      <button type="button" className="btn btn-quiet w-full" disabled={busy} onClick={onOtherWays}>Sign in another way</button>
    </div>
  );
}

function SignInForm({ onDone, onWallet }: { onDone: () => void; onWallet: () => void }) {
  const { status, busy, run } = useAction();
  const [active, setActive] = useState<SignInMethod | null>(null);
  const [email, setEmail] = useState("");

  const signIn = (method: SignInMethod, getLabel: () => Promise<string>) => {
    if (busy) return;
    setActive(method);
    void run(async () => {
      const label = await getLabel();
      setSession({ method, label });
      onDone();
      return "You are signed in.";
    });
  };
  const simulated = (label: string) => async () => {
    await wait(DEMO_TIMING.actionMs);
    return label;
  };
  const submitEmail = (event: FormEvent) => {
    event.preventDefault();
    const value = email.trim();
    signIn("email", async () => {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new FlowError("Enter a full email address, such as name@example.com.");
      return simulated(value)();
    });
  };

  return (
    <div className="grid gap-4">
      <p className="text-muted">Passkey and email sign-in are simulated. Every method opens the same sample balances, and no email or passkey request is sent.</p>
      <button type="button" className="btn btn-primary w-full" disabled={busy} onClick={() => signIn("passkey", simulated("Passkey user"))}>
        <BusyLabel busy={busy && active === "passkey"} working="Signing in">Use a passkey</BusyLabel>
      </button>
      <form className="grid gap-2 border-t border-line pt-4" onSubmit={submitEmail} noValidate>
        <label htmlFor="sign-in-email" className="font-semibold">Email address</label>
        <input id="sign-in-email" type="email" autoComplete="email" className="input" placeholder="name@example.com" value={email} onChange={(event) => setEmail(event.target.value)} />
        <button type="submit" className="btn btn-quiet w-full" disabled={busy}>
          <BusyLabel busy={busy && active === "email"} working="Signing in">Continue with email</BusyLabel>
        </button>
      </form>
      <div className="grid gap-2 border-t border-line pt-4">
        <button type="button" className="btn btn-dark w-full" disabled={busy} onClick={onWallet}>
          Connect Wallet
        </button>
        <button type="button" className="btn btn-quiet w-full" disabled={busy} onClick={() => signIn("sample", simulated(SAMPLE_ACCOUNT_LABEL))}>
          <BusyLabel busy={busy && active === "sample"} working="Signing in">Use the sample account</BusyLabel>
        </button>
      </div>
      <ActionNotice status={status} />
      <p className="border-t border-line pt-4 text-sm text-muted">Network fees are planned to be covered for you, so you will not need ETH.</p>
    </div>
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<"sign-in" | "wallet" | null>(null);
  const openSignIn = useCallback(() => setDialog("sign-in"), []);
  const openWallet = useCallback(() => setDialog("wallet"), []);
  const close = useCallback(() => setDialog(null), []);
  useWalletSync();
  const signOut = useCallback(async () => {
    setSession(null);
    await disconnectWallets().catch(() => undefined);
  }, []);
  const value = useMemo(() => ({ openSignIn, openWallet, signOut }), [openSignIn, openWallet, signOut]);
  return (
    <AuthContext value={value}>
      {children}
      <Modal open={dialog !== null} title={dialog === "wallet" ? "Connect Wallet" : "Sign in"} onClose={close}>
        {dialog === "wallet" ? <WalletForm onDone={close} onOtherWays={openSignIn} /> : <SignInForm onDone={close} onWallet={openWallet} />}
      </Modal>
    </AuthContext>
  );
}

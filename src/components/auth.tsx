"use client";

import { createContext, useCallback, useContext, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { connect, disconnect, getConnections } from "wagmi/actions";
import { injected } from "wagmi";
import { DEMO_TIMING, SAMPLE_ACCOUNT_LABEL } from "@/data/mockData";
import { wagmiConfig } from "@/lib/chain";
import { FlowError } from "@/lib/engine";
import { setSession, useAction, useSession, wait, type SignInMethod } from "@/lib/store";
import { robinhoodTestnetChain } from "@/lib/testnet";
import { ActionNotice, BusyLabel, Modal } from "./ui";

const AuthContext = createContext<{ openSignIn: () => void; signOut: () => Promise<void> } | null>(null);

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth must be used inside AuthProvider");
  return { ...auth, session: useSession() };
}

async function disconnectWallets() {
  await Promise.all(getConnections(wagmiConfig).map(({ connector }) => disconnect(wagmiConfig, { connector })));
}

async function connectWallet(): Promise<string> {
  if (!("ethereum" in window)) throw new FlowError("No wallet was found in this browser. Use the sample account, or sign in another way.");
  try {
    await disconnectWallets();
    const { accounts } = await connect(wagmiConfig, { connector: injected(), chainId: robinhoodTestnetChain.id });
    const address = accounts[0];
    if (!address) throw new FlowError("Your wallet did not share an account. Please try again.");
    return `${address.slice(0, 6)}…${address.slice(-4)}`;
  } catch (error) {
    if (error instanceof FlowError) throw error;
    throw new FlowError("Your wallet did not connect to Robinhood Chain Testnet. Approve the request in your wallet, then try again.");
  }
}

function SignInForm({ onDone }: { onDone: () => void }) {
  const { status, busy, run } = useAction();
  const [active, setActive] = useState<SignInMethod | "sample" | null>(null);
  const [email, setEmail] = useState("");

  const signIn = (choice: SignInMethod | "sample", getLabel: () => Promise<string>) => {
    if (busy) return;
    setActive(choice);
    void run(async () => {
      const label = await getLabel();
      setSession({ method: choice === "sample" ? "wallet" : choice, label });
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
      <p className="text-muted">Sign-in is simulated. Every method opens the same sample balances, and no email or passkey request is sent.</p>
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
        <button type="button" className="btn btn-quiet w-full" disabled={busy} onClick={() => signIn("wallet", connectWallet)}>
          <BusyLabel busy={busy && active === "wallet"} working="Check your wallet">Connect a browser wallet</BusyLabel>
        </button>
        <button type="button" className="btn btn-quiet w-full" disabled={busy} onClick={() => signIn("sample", simulated(SAMPLE_ACCOUNT_LABEL))}>
          <BusyLabel busy={busy && active === "sample"} working="Signing in">Use the sample account</BusyLabel>
        </button>
        <p className="text-sm text-muted">A wallet only shares its public address, on {robinhoodTestnetChain.name}. This prototype never asks it to send anything.</p>
      </div>
      <ActionNotice status={status} />
      <p className="border-t border-line pt-4 text-sm text-muted">Network fees are planned to be covered for you, so you will not need ETH.</p>
    </div>
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const openSignIn = useCallback(() => setOpen(true), []);
  const signOut = useCallback(async () => {
    setSession(null);
    await disconnectWallets().catch(() => undefined);
  }, []);
  const value = useMemo(() => ({ openSignIn, signOut }), [openSignIn, signOut]);
  return (
    <AuthContext value={value}>
      {children}
      <Modal open={open} title="Sign in" onClose={() => setOpen(false)}>
        <SignInForm onDone={() => setOpen(false)} />
      </Modal>
    </AuthContext>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { encode } from "uqr";
import type { Connector } from "wagmi";
import { robinhoodChain } from "@/config/network";
import { PHONE_WALLETS, appLink, type PhoneWallet } from "@/config/phoneWallets";
import { connectPhone, rememberApp, usePairingCode } from "@/lib/phoneWallet";
import { useAction } from "@/lib/store";
import { ActionNotice, BusyLabel } from "./ui";

/** Always black on white with a clear edge, because many scanners cannot read a dark one. */
function QrCode({ value, label }: { value: string; label: string }) {
  const { size, path } = useMemo(() => {
    const { data, size: width } = encode(value, { ecc: "L", border: 3 });
    return { size: width, path: data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ""))).join("") };
  }, [value]);
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className="mx-auto w-full max-w-72 rounded-2xl border border-line">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

function CopyCode({ code }: { code: string }) {
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const copy = () => navigator.clipboard.writeText(code).then(() => setCopied("yes"), () => setCopied("failed"));
  return (
    <>
      <button type="button" className="btn btn-quiet w-full" onClick={() => void copy()}>{copied === "yes" ? "Code copied" : "Copy the code instead"}</button>
      {copied && <p role="status" className="text-sm text-muted">{copied === "yes" ? "Paste it into your wallet's WalletConnect screen. Do not share it with anyone." : "Your browser did not allow copying."}</p>}
    </>
  );
}

/** Wallet apps on a phone, connected through WalletConnect: a code to scan from a computer, or a button that opens the app. */
export function PhoneWallets({ onPhone, connect, onDone }: { onPhone: boolean; connect: (connector: Connector) => Promise<void>; onDone: () => void }) {
  const [chosen, setChosen] = useState<PhoneWallet | "other" | null>(null);
  const { status, run, clear } = useAction();
  const code = usePairingCode();
  const opened = useRef("");
  const wallet = chosen === "other" ? null : chosen;
  const link = code ? (wallet ? appLink(wallet.app, code) : code) : null;

  // The code arrives a moment after the tap. If the phone blocks this, the button below does the same.
  useEffect(() => {
    if (!onPhone || !wallet || !link || opened.current === link) return;
    opened.current = link;
    window.location.href = link;
  }, [onPhone, wallet, link]);

  const start = (next: PhoneWallet | "other") => {
    setChosen(next);
    rememberApp(onPhone && next !== "other" ? next : null);
    void run(async () => {
      await connectPhone(connect);
      onDone();
      return "Your wallet is connected.";
    });
  };

  if (!chosen) {
    return (
      <div className="grid grid-cols-3 gap-2">
        {PHONE_WALLETS.map((item) => (
          <button key={item.name} type="button" className="btn btn-quiet h-full !flex-col !gap-2 !rounded-2xl !px-1 !py-3 text-center text-sm leading-tight" onClick={() => start(item)}>
            <img src={item.icon} alt="" width={44} height={44} className="size-11 rounded-xl" />
            {item.name}
          </button>
        ))}
        <button type="button" className="btn btn-quiet col-span-3 w-full" onClick={() => start("other")}>Another wallet app</button>
      </div>
    );
  }

  const name = wallet?.name ?? "your wallet app";
  return (
    <div className="grid gap-3">
      <p className="flex items-center gap-3 text-lg font-bold">
        {wallet && <img src={wallet.icon} alt="" width={44} height={44} className="size-11 rounded-xl" />}
        {wallet?.name ?? "Another wallet app"}
      </p>
      {status.kind === "error" ? (
        <>
          <ActionNotice status={status} />
          <button type="button" className="btn btn-dark w-full" onClick={() => start(chosen)}>Try again</button>
        </>
      ) : !code || !link ? (
        <p role="status" className="flex min-h-40 items-center justify-center gap-3 rounded-2xl bg-sunken p-4 font-semibold"><BusyLabel busy working="Getting a connection code">{null}</BusyLabel></p>
      ) : (
        <>
          {onPhone ? (
            <a href={link} className="btn btn-dark min-h-12 w-full">Open {name}</a>
          ) : (
            <QrCode value={code} label={`Connection code to scan with ${name}`} />
          )}
          <p className="text-muted">
            {onPhone ? `Approve the connection in ${name}, then come back to this page.` : `Open ${name} on your phone, find its scan button, and scan this code. Your phone's normal camera will not work.`} If it asks to add or switch to {robinhoodChain.name}, approve that too.
          </p>
          <CopyCode code={code} />
        </>
      )}
      <button
        type="button"
        className="btn btn-quiet w-full"
        onClick={() => {
          clear();
          setChosen(null);
        }}
      >
        Choose another wallet
      </button>
    </div>
  );
}

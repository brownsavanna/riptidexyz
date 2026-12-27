"use client";

import { useState } from "react";
import { getAddress, isAddress, zeroAddress, type Abi, type Address, type Hex } from "viem";
import { deployContract, simulateContract, waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { PROVIDERS, USDG_ADDRESS, explorerAddress, robinhoodChain } from "@/config/network";
import { escrowAbi, vaultAbi } from "@/contracts/abi";
import { wagmiConfig } from "@/lib/chain";
import { FlowError } from "@/lib/errors";
import { useAction } from "@/lib/store";
import { confirmTransaction, connectedAccount, explain } from "@/lib/wallet";
import { useAuth } from "../auth";
import { ActionNotice, BusyLabel, ExternalLink, PageTitle } from "../ui";

const chainId = robinhoodChain.id;
/** Whole USDG. Small on purpose until the contracts are audited. The owner can change both later with setLimits. */
const MAX_MINT = 500n;
const MAX_VAULT = 10_000n;

interface Progress {
  vault?: { address: Address; block: bigint };
  vendors: Address[];
  escrow?: Address;
}

async function deploy(account: Address, abi: Abi, bytecode: Hex, args: readonly unknown[]): Promise<{ address: Address; block: bigint }> {
  let hash: Hex;
  try {
    await connectedAccount(account);
    hash = await deployContract(wagmiConfig, { abi, bytecode, args, account, chainId });
  } catch (error) {
    throw explain(error);
  }
  const receipt = await waitForTransactionReceipt(wagmiConfig, { hash, chainId, timeout: 180_000 }).catch(() => {
    throw new FlowError(`This was sent, but is not confirmed yet. Look up ${hash} on Blockscout before you try again.`);
  });
  if (receipt.status !== "success" || !receipt.contractAddress) throw new FlowError("The network rejected the deployment. Only the network fee was used.");
  return { address: getAddress(receipt.contractAddress), block: receipt.blockNumber };
}

export function DeployView() {
  const { address: account, openWallet } = useAuth();
  const { status, busy, run } = useAction();
  const [arbiter, setArbiter] = useState("");
  const [progress, setProgress] = useState<Progress>({ vendors: [] });
  const [step, setStep] = useState("");
  const arbiterProblem = isAddress(arbiter.trim()) && arbiter.trim() !== zeroAddress ? null : "Enter the full address of the arbiter.";
  const done = Boolean(progress.escrow);

  const start = () => {
    if (!account || arbiterProblem) return;
    // Each finished step is kept, so pressing the button again after a problem carries on from there.
    let current = progress;
    const keep = (next: Partial<Progress>) => setProgress((current = { ...current, ...next }));
    void run(async () => {
      const { vaultBytecode, escrowBytecode } = await import("@/contracts/bytecode");
      if (!current.vault) {
        setStep("1 of 4: deploy the Vault");
        keep({ vault: await deploy(account, vaultAbi as Abi, vaultBytecode, [USDG_ADDRESS, account, MAX_MINT * 1_000_000n, MAX_VAULT * 1_000_000n]) });
      }
      for (const [index, { name, payTo }] of [PROVIDERS.texel, PROVIDERS.latens].entries()) {
        if (current.vendors.includes(payTo)) continue;
        setStep(`${index + 2} of 4: approve ${name}`);
        let hash: Hex;
        try {
          const { request } = await simulateContract(wagmiConfig, { address: current.vault!.address, abi: vaultAbi, functionName: "setVendor", args: [payTo, true], account: await connectedAccount(account), chainId });
          hash = await writeContract(wagmiConfig, request);
        } catch (error) {
          throw explain(error);
        }
        await confirmTransaction(hash);
        keep({ vendors: [...current.vendors, payTo] });
      }
      if (!current.escrow) {
        setStep("4 of 4: deploy the escrow");
        keep({ escrow: (await deploy(account, escrowAbi as Abi, escrowBytecode, [USDG_ADDRESS, account, getAddress(arbiter.trim())])).address });
      }
      return "Both contracts are deployed.";
    });
  };

  const settings = progress.vault && [
    `NEXT_PUBLIC_VAULT_ADDRESS=${progress.vault.address}`,
    ...(progress.escrow ? [`NEXT_PUBLIC_ESCROW_ADDRESS=${progress.escrow}`] : []),
    `NEXT_PUBLIC_USDG_ADDRESS=${USDG_ADDRESS}`,
    `NEXT_PUBLIC_DEPLOY_BLOCK=${progress.vault.block}`,
  ].join("\n");

  return (
    <>
      <PageTitle title="Deploy the contracts">
        Puts the Vault and the rental escrow on {robinhoodChain.name} (chain ID {chainId}). Your wallet asks you to approve four transactions, paid with real ETH. The wallet you use becomes the owner.
      </PageTitle>
      <div className="panel-lift grid max-w-2xl gap-4 p-4 sm:p-7">
        <p className="rounded-2xl bg-sunken p-4">The Vault starts with a limit of {String(MAX_MINT)} USDG a purchase and {MAX_VAULT.toLocaleString("en-US")} USDG in total. Keep them low until the contracts have been audited.</p>
        {account ? (
          <>
            <p className="break-all">Owner: <code className="font-mono text-sm">{account}</code></p>
            <div>
              <label htmlFor="arbiter" className="font-semibold">Arbiter address</label>
              <p id="arbiter-help" className="mt-1 mb-2 text-sm text-muted">This wallet confirms that escrow rentals started, and settles them. Use a different wallet from the owner.</p>
              <input id="arbiter" className="input font-mono text-sm" autoComplete="off" spellCheck={false} placeholder="0x…" value={arbiter} disabled={busy || done} aria-describedby="arbiter-help" onChange={(event) => setArbiter(event.target.value)} />
              <p className="mt-1 font-medium text-bad empty:hidden">{arbiter && arbiterProblem}</p>
            </div>
            <button type="button" className="btn btn-primary" disabled={busy || done || Boolean(arbiterProblem)} onClick={start}>
              <BusyLabel busy={busy} working={step}>{progress.vault && !done ? "Carry on" : `Deploy to ${robinhoodChain.name}`}</BusyLabel>
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-primary" onClick={openWallet}>Choose a wallet</button>
        )}
        <ActionNotice status={status} />
        {settings && progress.vault && (
          <div className="grid gap-2">
            <p className="font-semibold">{done ? "Add these on Vercel, then redeploy" : "Finished so far. Keep this"}</p>
            <pre data-testid="deployed" className="rounded-2xl bg-sunken p-3 font-mono text-sm break-all whitespace-pre-wrap select-all">{settings}</pre>
            <ExternalLink href={explorerAddress(progress.vault.address)} className="btn btn-quiet">See the Vault on Blockscout</ExternalLink>
          </div>
        )}
      </div>
    </>
  );
}

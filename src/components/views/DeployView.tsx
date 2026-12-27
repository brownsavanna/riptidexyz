"use client";

import { useState } from "react";
import { getAddress, type Abi, type Address, type Hex } from "viem";
import { deployContract, simulateContract, waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { PROVIDERS, USDG_ADDRESS, explorerAddress, robinhoodChain } from "@/config/network";
import { vaultAbi } from "@/contracts/abi";
import { wagmiConfig } from "@/lib/chain";
import { FlowError } from "@/lib/errors";
import { useAction } from "@/lib/store";
import { confirmTransaction, connectedAccount, explain } from "@/lib/wallet";
import { useAuth } from "../auth";
import { ActionNotice, BusyLabel, ExternalLink, PageTitle } from "../ui";

const chainId = robinhoodChain.id;
/** Whole USDG. Small on purpose until the Vault is audited. The owner can change both later with setLimits. */
const MAX_MINT = 500n;
const MAX_VAULT = 10_000n;

interface Progress {
  vault?: { address: Address; block: bigint };
  vendors: Address[];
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
  const [progress, setProgress] = useState<Progress>({ vendors: [] });
  const [step, setStep] = useState("");
  const done = progress.vendors.length === 2;

  const start = () => {
    if (!account) return;
    // Each finished step is kept, so pressing the button again after a problem carries on from there.
    let current = progress;
    const keep = (next: Partial<Progress>) => setProgress((current = { ...current, ...next }));
    void run(async () => {
      const { vaultBytecode } = await import("@/contracts/bytecode");
      if (!current.vault) {
        setStep("1 of 3: deploy the Vault");
        keep({ vault: await deploy(account, vaultAbi as Abi, vaultBytecode, [USDG_ADDRESS, account, MAX_MINT * 1_000_000n, MAX_VAULT * 1_000_000n]) });
      }
      for (const [index, { name, payTo }] of [PROVIDERS.texel, PROVIDERS.latens].entries()) {
        if (current.vendors.includes(payTo)) continue;
        setStep(`${index + 2} of 3: approve ${name}`);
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
      return "The Vault is deployed, and Texel and LATENS are approved.";
    });
  };

  const settings = progress.vault && [
    `NEXT_PUBLIC_VAULT_ADDRESS=${progress.vault.address}`,
    `NEXT_PUBLIC_USDG_ADDRESS=${USDG_ADDRESS}`,
    `NEXT_PUBLIC_DEPLOY_BLOCK=${progress.vault.block}`,
  ].join("\n");

  return (
    <>
      <PageTitle title="Deploy the Vault">
        Puts the Vault on {robinhoodChain.name} (chain ID {chainId}), then approves Texel and LATENS. Your wallet asks you to approve three transactions, paid with real ETH. The wallet you use becomes the owner.
      </PageTitle>
      <div className="panel-lift grid max-w-2xl gap-4 p-4 sm:p-7">
        <p className="rounded-2xl bg-sunken p-4">The Vault starts with a limit of {String(MAX_MINT)} USDG a purchase and {MAX_VAULT.toLocaleString("en-US")} USDG in total. Keep them low until it has been audited.</p>
        <p className="rounded-2xl bg-sunken p-4">Each purchase and redemption pays a 0.25% fee. All of it is set aside for the owner&apos;s wallet, apart from the reserves that back the credits. The owner can change the split and the wallet later.</p>
        {account ? (
          <>
            <p className="break-all">Owner: <code className="font-mono text-sm">{account}</code></p>
            <button type="button" className="btn btn-primary" disabled={busy || done} onClick={start}>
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

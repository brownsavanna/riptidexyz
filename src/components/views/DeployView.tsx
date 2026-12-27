"use client";

import { useState } from "react";
import { getAddress } from "viem";
import { deployContract, getConnection, switchChain, waitForTransactionReceipt } from "wagmi/actions";
import { vaultAbi } from "@/contracts/abi";
import { wagmiConfig } from "@/lib/chain";
import { FlowError } from "@/lib/engine";
import { useAction } from "@/lib/store";
import { robinhoodTestnetChain } from "@/lib/testnet";
import { explain, readVault } from "@/lib/vault";
import { useAuth } from "../auth";
import { ActionNotice, BusyLabel, PageTitle } from "../ui";
import { useWalletAddress } from "../useVault";

const chainId = robinhoodTestnetChain.id;

export function DeployView() {
  const account = useWalletAddress();
  const { openWallet } = useAuth();
  const { status, busy, run } = useAction();
  const [address, setAddress] = useState<string | null>(null);

  const deploy = () =>
    void run(async () => {
      let hash: `0x${string}`;
      try {
        const { vaultBytecode } = await import("@/contracts/bytecode");
        if (getConnection(wagmiConfig).chainId !== chainId) await switchChain(wagmiConfig, { chainId });
        hash = await deployContract(wagmiConfig, { abi: vaultAbi, bytecode: vaultBytecode, chainId });
      } catch (error) {
        throw explain(error);
      }
      const receipt = await waitForTransactionReceipt(wagmiConfig, { hash, chainId, timeout: 180_000 }).catch(() => {
        throw new FlowError(`This was sent, but is not confirmed yet. Look up ${hash} on the explorer before you try again.`);
      });
      if (receipt.status !== "success" || !receipt.contractAddress) throw new FlowError("The network rejected the deployment. Only the network fee was used.");
      setAddress(getAddress(receipt.contractAddress));
      await readVault(receipt.contractAddress).catch(() => {
        throw new FlowError("The Vault was deployed, but the network has not shown it yet. Keep the address below.");
      });
      return "The Vault is deployed and answering.";
    });

  return (
    <>
      <PageTitle title="Deploy the Vault">
        Puts the test Vault, test USDG and five credits on {robinhoodTestnetChain.name} (chain ID {chainId}). Your wallet asks you to approve one transaction, paid with test ETH.
      </PageTitle>
      <div className="panel-lift grid max-w-2xl gap-4 p-4 sm:p-7">
        {account ? (
          <>
            <p className="break-all">Connected: <code className="font-mono text-sm">{account}</code></p>
            <button type="button" className="btn btn-primary" disabled={busy || Boolean(address)} onClick={deploy}>
              <BusyLabel busy={busy} working="Check your wallet, then wait">Deploy to the testnet</BusyLabel>
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-primary" onClick={openWallet}>Choose a wallet</button>
        )}
        <ActionNotice status={status} />
        {address && (
          <div className="grid gap-2">
            <p className="font-semibold">Vault address</p>
            <code data-testid="vault-address" className="rounded-2xl bg-sunken p-3 font-mono text-sm break-all">{address}</code>
            <p className="text-muted">On Vercel, add it as NEXT_PUBLIC_VAULT_ADDRESS, then redeploy. The address is public and safe to share.</p>
          </div>
        )}
      </div>
    </>
  );
}

"use client";

import { useEffect, useMemo } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { useSignMessage, useSignTransaction, useWallets } from "@privy-io/react-auth/solana";
import type { TransactionSigner } from "../solana/submit";

export interface PrivyBridgeState {
  ready: boolean;
  authenticated: boolean;
  signer: TransactionSigner | null;
  login: () => void;
  logout: () => Promise<void>;
}

/** Reads Privy's state (inside <PrivyProvider>) and hands it to the session provider. */
export function PrivyBridge({ onChange }: { onChange: (state: PrivyBridgeState) => void }) {
  const { ready, authenticated, login, logout } = usePrivy();
  const { wallets, ready: walletsReady } = useWallets();
  const { signMessage } = useSignMessage();
  const { signTransaction } = useSignTransaction();

  const wallet = useMemo(
    () => wallets.find((w) => w.standardWallet.name === "Privy") ?? wallets[0] ?? null,
    [wallets],
  );

  const signer = useMemo<TransactionSigner | null>(() => {
    if (!wallet || !walletsReady) return null;
    return {
      address: wallet.address,
      async signMessage(message) {
        const { signature } = await signMessage({ message, wallet });
        return signature;
      },
      async signTransaction(transaction) {
        const { signedTransaction } = await signTransaction({ transaction, wallet, chain: "solana:devnet" });
        return signedTransaction;
      },
    };
  }, [wallet, walletsReady, signMessage, signTransaction]);

  useEffect(() => {
    onChange({ ready, authenticated, signer, login: () => login(), logout });
  }, [ready, authenticated, signer, login, logout, onChange]);

  return null;
}

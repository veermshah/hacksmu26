"use client";

import { useMemo } from "react";
import { useWallet } from "@solana/wallet-adapter-react";

export function useWalletIdentity() {
    const { publicKey, connected } = useWallet();

    return useMemo(() => {
        if (connected && publicKey) {
            return {
                walletAddress: publicKey.toBase58(),
                mode: "wallet" as const,
            };
        }

        return {
            walletAddress: "DEV_USER_WALLET_1",
            mode: "mock" as const,
        };
    }, [connected, publicKey]);
}

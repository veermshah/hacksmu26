"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletIdentity } from "@/hooks/use-wallet-identity";
import { Badge } from "@/components/ui/badge";

const WalletMultiButton = dynamic(
    async () =>
        import("@solana/wallet-adapter-react-ui").then((mod) => mod.WalletMultiButton),
    { ssr: false },
);

export function WalletConnectButton() {
    const { mode, walletAddress } = useWalletIdentity();
    const { connected } = useWallet();
    const syncedWalletRef = useRef<string | null>(null);

    useEffect(() => {
        const nextWallet =
            connected && walletAddress ? walletAddress : "DEV_USER_WALLET_1";

        if (syncedWalletRef.current === nextWallet) {
            return;
        }

        syncedWalletRef.current = nextWallet;

        void (async () => {
            await fetch("/api/mock-login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ walletAddress: nextWallet }),
            });

            if (connected && walletAddress) {
                await fetch("/api/faucet/shc", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ walletAddress }),
                });
            }
        })();
    }, [connected, walletAddress]);

    return (
        <div className="flex items-center gap-2">
            <WalletMultiButton className="h-10! rounded-xl! bg-cyan-500! text-slate-950! hover:bg-cyan-400!" />
            {mode === "mock" ? (
                <Badge className="border-amber-600 text-amber-300">
                    Demo wallet
                </Badge>
            ) : null}
        </div>
    );
}

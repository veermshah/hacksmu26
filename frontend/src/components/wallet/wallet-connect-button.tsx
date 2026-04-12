"use client";

import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { useWalletIdentity } from "@/hooks/use-wallet-identity";
import { Badge } from "@/components/ui/badge";

export function WalletConnectButton() {
    const { mode } = useWalletIdentity();

    return (
        <div className="flex items-center gap-2">
            <WalletMultiButton className="h-10! rounded-xl! bg-cyan-500! text-slate-950! hover:bg-cyan-400!" />
            {mode === "mock" ? (
                <Badge className="border-amber-600 text-amber-300">
                    Mock identity
                </Badge>
            ) : null}
        </div>
    );
}

"use client";

import { useEffect, useState } from "react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { useWalletIdentity } from "@/hooks/use-wallet-identity";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export function WalletConnectButton() {
    const { mode } = useWalletIdentity();
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    return (
        <div className="flex items-center gap-2">
            {mounted ? (
                <WalletMultiButton className="h-10! rounded-xl! bg-cyan-500! text-slate-950! hover:bg-cyan-400!" />
            ) : (
                <Button type="button" className="h-10 rounded-xl" disabled>
                    Select Wallet
                </Button>
            )}
            {mounted && mode === "mock" ? (
                <Badge className="border-amber-600 text-amber-300">
                    Mock identity
                </Badge>
            ) : null}
        </div>
    );
}

"use client";

import type { ReactNode } from "react";
import { WalletContextProvider } from "@/components/wallet/wallet-provider";
import { ToastProvider } from "@/components/ui/toast";
import { HackOddsAuthProvider } from "@/lib/privy/provider";

/** App-wide client providers: wallet adapter, then the session layer (Privy + SIWS), then toasts. */
export function Providers({ children }: { children: ReactNode }) {
    return (
        <WalletContextProvider>
            <HackOddsAuthProvider>
                <ToastProvider>{children}</ToastProvider>
            </HackOddsAuthProvider>
        </WalletContextProvider>
    );
}

"use client";

import type { ReactNode } from "react";
import { WalletContextProvider } from "@/components/wallet/wallet-provider";
import { ToastProvider } from "@/components/ui/toast";

/**
 * App-wide client providers. The session layer (Privy + wallet adapter) mounts here:
 * if use-session needs its own provider, wrap it around {children} inside WalletContextProvider.
 */
export function Providers({ children }: { children: ReactNode }) {
    return (
        <WalletContextProvider>
            <ToastProvider>{children}</ToastProvider>
        </WalletContextProvider>
    );
}

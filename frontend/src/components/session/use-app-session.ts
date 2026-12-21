"use client";

import { useMemo } from "react";
import { useSession, type SignInOptions } from "@/hooks/use-session";
import { normalizeIdentity, normalizeStatus, type SessionStatus, type ViewerIdentity } from "./normalize";

export interface AppSession extends ViewerIdentity {
    status: SessionStatus;
    /** Email / Google / GitHub sign-in (Privy) is configured. */
    privyEnabled: boolean;
    /** "Play as guest" is offered (devnet only). */
    guestEnabled: boolean;
    /** Signed in with this browser's guest wallet. */
    isGuest: boolean;
    signIn: (options?: SignInOptions) => Promise<void>;
    signOut: () => Promise<void>;
    /** Guest wallet secret key as a Solana keypair JSON array, or null. */
    exportGuestKey: () => string | null;
}

/** UI-side view of useSession() (spec: { wallet, user, status, signIn, signOut }). */
export function useAppSession(): AppSession {
    const raw = useSession() as unknown as {
        status?: unknown;
        privyEnabled?: unknown;
        guestEnabled?: unknown;
        isGuest?: unknown;
        signIn?: (options?: SignInOptions) => unknown;
        signOut?: () => unknown;
        exportGuestKey?: () => string | null;
    };
    const identity = normalizeIdentity(raw);
    const status = normalizeStatus(raw?.status, identity.wallet);
    const { signIn, signOut, exportGuestKey } = raw ?? {};
    const privyEnabled = raw?.privyEnabled === true;
    const guestEnabled = raw?.guestEnabled === true;
    const isGuest = raw?.isGuest === true;

    return useMemo(
        () => ({
            ...identity,
            status,
            privyEnabled,
            guestEnabled,
            isGuest,
            signIn: async (options?: SignInOptions) => {
                await signIn?.(options);
            },
            signOut: async () => {
                await signOut?.();
            },
            exportGuestKey: () => exportGuestKey?.() ?? null,
        }),
        // identity fields are primitives, so depend on them directly
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [identity.wallet, identity.displayName, identity.balance, identity.role, status, privyEnabled, guestEnabled, isGuest, signIn, signOut, exportGuestKey],
    );
}

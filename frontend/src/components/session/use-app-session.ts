"use client";

import { useMemo } from "react";
import { useSession } from "@/hooks/use-session";
import { normalizeIdentity, normalizeStatus, type SessionStatus, type ViewerIdentity } from "./normalize";

export interface AppSession extends ViewerIdentity {
    status: SessionStatus;
    signIn: () => Promise<void>;
    signOut: () => Promise<void>;
}

/** UI-side view of useSession() (spec: { wallet, user, status, signIn, signOut }). */
export function useAppSession(): AppSession {
    const raw = useSession() as unknown as {
        status?: unknown;
        signIn?: () => unknown;
        signOut?: () => unknown;
    };
    const identity = normalizeIdentity(raw);
    const status = normalizeStatus(raw?.status, identity.wallet);
    const { signIn, signOut } = raw ?? {};

    return useMemo(
        () => ({
            ...identity,
            status,
            signIn: async () => {
                await signIn?.();
            },
            signOut: async () => {
                await signOut?.();
            },
        }),
        // identity fields are primitives, so depend on them directly
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [identity.wallet, identity.displayName, identity.balance, identity.role, status, signIn, signOut],
    );
}

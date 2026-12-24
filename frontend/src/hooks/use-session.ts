"use client";

import { useSessionContext, type SessionContextValue } from "@/lib/privy/session-context";

/**
 * The signed-in player, from the SIWS session cookie (spec: useSession(): { wallet, user,
 * status, signIn, signOut }). Requires <HackOddsAuthProvider> from src/lib/privy/provider.tsx.
 *
 * - wallet: base58 address or null
 * - user: { wallet, role, displayName, balance (whole credits), registered } or null
 * - status: "loading" | "authenticated" | "unauthenticated"
 * - signIn({ method?: "wallet" | "email" }): connects (wallet modal or Privy) and signs the SIWS message
 * - signOut(): clears the cookie and disconnects
 */
export function useSession(): SessionContextValue {
  return useSessionContext();
}

export type { SessionContextValue, SessionUser, SessionStatus, SignInOptions } from "@/lib/privy/session-context";

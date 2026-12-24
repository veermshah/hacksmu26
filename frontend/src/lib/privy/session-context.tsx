"use client";

import { createContext, useContext } from "react";
import type { GrantClaimResult } from "../solana/signup-grant";
import type { TransactionSigner } from "../solana/submit";

export type SessionStatus = "loading" | "authenticated" | "unauthenticated";
export type SessionRole = "admin" | "organizer" | "player";

export interface SessionUser {
  wallet: string;
  role: SessionRole;
  displayName: string | null;
  /** Whole credits (null until the wallet has registered on chain). */
  balance: number | null;
  registered: boolean;
}

export interface SignInOptions {
  /**
   * "wallet": an external Solana wallet; "email": Privy (email, Google, GitHub); "guest": a
   * devnet keypair kept in this browser's localStorage. Default: whatever is available.
   */
  method?: "wallet" | "email" | "guest";
}

/**
 * The signed-in wallet's one-time signup grant (register_user on chain).
 * unknown: signed out or still loading; unregistered: no UserAccount yet; registering: a
 * claim is in flight; registered: the grant is in the balance; error: the last claim failed.
 */
export interface SignupGrantState {
  status: "unknown" | "unregistered" | "registering" | "registered" | "error";
  error: string | null;
}

export interface ClaimSignupGrantOptions {
  /** A claim nobody clicked for: only send it if the server sponsors it (no fee prompt). */
  background?: boolean;
}

export interface SessionContextValue {
  wallet: string | null;
  user: SessionUser | null;
  status: SessionStatus;
  /** Set while a sign-in is waiting on the user (wallet pick, Privy login, signature). */
  signingIn: boolean;
  error: string | null;
  privyEnabled: boolean;
  /** Guest wallets are offered (devnet only). */
  guestEnabled: boolean;
  /** True when the signed-in wallet is this browser's guest wallet. */
  isGuest: boolean;
  signIn(options?: SignInOptions): Promise<void>;
  signOut(): Promise<void>;
  /** Reloads the session from the server; resolves to the signed-in user or null. */
  refresh(): Promise<SessionUser | null>;
  /** The connected signer for the signed-in wallet, or null if it isn't connected right now. */
  getSigner(): TransactionSigner | null;
  /** The guest wallet's secret key as a Solana CLI keypair file (JSON array), or null if there is none. */
  exportGuestKey(): string | null;
  signupGrant: SignupGrantState;
  /**
   * Registers the signed-in wallet on chain (gasless when sponsored) and refreshes the
   * session so the balance shows. Concurrent calls for one wallet share one transaction.
   */
  claimSignupGrant(options?: ClaimSignupGrantOptions): Promise<GrantClaimResult>;
}

export const SessionContext = createContext<SessionContextValue | null>(null);

export function useSessionContext(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error("useSession must be used inside <HackOddsAuthProvider> (src/lib/privy/provider.tsx).");
  }
  return ctx;
}

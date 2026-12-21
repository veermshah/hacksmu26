"use client";

import { createContext, useContext } from "react";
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
  refresh(): Promise<void>;
  /** The connected signer for the signed-in wallet, or null if it isn't connected right now. */
  getSigner(): TransactionSigner | null;
  /** The guest wallet's secret key as a Solana CLI keypair file (JSON array), or null if there is none. */
  exportGuestKey(): string | null;
}

export const SessionContext = createContext<SessionContextValue | null>(null);

export function useSessionContext(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error("useSession must be used inside <HackOddsAuthProvider> (src/lib/privy/provider.tsx).");
  }
  return ctx;
}

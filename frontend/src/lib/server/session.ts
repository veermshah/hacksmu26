import { cookies, headers } from "next/headers";
import { getRoleCached, type AppRole } from "./roles";
import {
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  createSessionToken,
  verifySessionToken,
} from "./session-token";

export interface Session {
  /** Wallet address (base58) proven by a SIWS signature. */
  wallet: string;
  /**
   * Display role from the read cache (60 s). Use it for routing and UI only; server
   * actions re-check the role on chain before any organizer write.
   */
  role: AppRole;
  sessionId: string;
  issuedAt: Date;
  expiresAt: Date;
}

export function getSessionSecret(): string | null {
  const secret = process.env.SESSION_SECRET;
  return secret && secret.length >= 32 ? secret : null;
}

/** Solana cluster name used as the SIWS chain id. */
export function getChainId(): string {
  return process.env.NEXT_PUBLIC_SOLANA_NETWORK?.trim() || "devnet";
}

/**
 * Domain the SIWS message must name. SIWS_DOMAIN pins it (recommended in production,
 * e.g. "hackodds.app"); otherwise the request's Host header is used.
 */
export async function getExpectedDomain(): Promise<string | null> {
  const pinned = process.env.SIWS_DOMAIN?.trim();
  if (pinned) return pinned;
  // Only Host: X-Forwarded-Host can be supplied by a relaying phishing site.
  const h = await headers();
  return h.get("host");
}

/**
 * The only way server code learns who the user is. Returns null for anonymous
 * visitors, tampered or expired cookies, or when SESSION_SECRET is not configured.
 */
export async function getSession(): Promise<Session | null> {
  // Read cookies first, even without a secret: it marks the calling page as dynamic, so a
  // build that lacks SESSION_SECRET can't prerender signed-in pages (e.g. /portfolio) as
  // permanently signed out.
  const store = await cookies();
  const secret = getSessionSecret();
  if (!secret) return null;
  const payload = verifySessionToken(store.get(SESSION_COOKIE)?.value, secret);
  if (!payload) return null;
  return {
    wallet: payload.sub,
    role: await getRoleCached(payload.sub),
    sessionId: payload.sid,
    issuedAt: new Date(payload.iat * 1000),
    expiresAt: new Date(payload.exp * 1000),
  };
}

export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) throw new Error("Sign in required.");
  return session;
}

export async function startSession(wallet: string): Promise<Session> {
  const secret = getSessionSecret();
  if (!secret) throw new Error("SESSION_SECRET must be set to at least 32 characters.");
  const { token, payload } = createSessionToken(wallet, secret);
  const role = await getRoleCached(wallet);
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  return {
    wallet,
    role,
    sessionId: payload.sid,
    issuedAt: new Date(payload.iat * 1000),
    expiresAt: new Date(payload.exp * 1000),
  };
}

export async function endSession(): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
}

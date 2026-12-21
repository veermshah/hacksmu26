import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { randomBytes } from "node:crypto";

/** Session lifetime: 7 days. */
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
export const SESSION_COOKIE = "hackodds_session";

export interface SessionPayload {
  v: 1;
  /** Wallet address (base58). */
  sub: string;
  /** Issued at, unix seconds. */
  iat: number;
  /** Expires at, unix seconds. */
  exp: number;
  /** Random session id. */
  sid: string;
}

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

function keyBytes(secret: string): Uint8Array {
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must be set to at least 32 characters.");
  }
  return enc.encode(secret);
}

function mac(secret: string, body: string): Uint8Array {
  return hmac(sha256, keyBytes(secret), enc.encode(body));
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export function createSessionToken(
  wallet: string,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
  ttlSeconds = SESSION_TTL_SECONDS,
): { token: string; payload: SessionPayload } {
  const payload: SessionPayload = {
    v: 1,
    sub: wallet,
    iat: nowSeconds,
    exp: nowSeconds + ttlSeconds,
    sid: randomBytes(12).toString("hex"),
  };
  const body = b64url(enc.encode(JSON.stringify(payload)));
  return { token: `${body}.${b64url(mac(secret, body))}`, payload };
}

/** Returns the payload when the token is authentic and unexpired, otherwise null. */
export function verifySessionToken(
  token: string | undefined | null,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): SessionPayload | null {
  if (!token || token.length > 1024) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  let expected: Uint8Array;
  try {
    expected = mac(secret, body);
  } catch {
    return null;
  }
  const given = new Uint8Array(Buffer.from(sig, "base64url"));
  if (!constantTimeEqual(given, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SessionPayload;
    if (payload.v !== 1 || typeof payload.sub !== "string" || typeof payload.exp !== "number") return null;
    if (payload.exp <= nowSeconds) return null;
    if (payload.iat > nowSeconds + 60) return null;
    return payload;
  } catch {
    return null;
  }
}

import { ed25519 } from "@noble/curves/ed25519.js";
import bs58 from "bs58";
import { parseSiwsMessage, type SiwsFields } from "../solana/siws";

export const NONCE_TTL_SECONDS = 5 * 60;
/** Clock skew tolerated for a message issued "in the future". */
const FUTURE_SKEW_SECONDS = 60;

export type SiwsCheck =
  | { ok: true; fields: SiwsFields }
  | { ok: false; error: string };

function decodeBase58(value: string, expectedLength: number): Uint8Array | null {
  try {
    const bytes = bs58.decode(value);
    return bytes.length === expectedLength ? bytes : null;
  } catch {
    return null;
  }
}

/**
 * Checks everything about a SIWS sign-in except the nonce (which needs storage):
 * message shape, domain, chain, issued-at window and the ed25519 signature.
 */
export function verifySiwsMessage(input: {
  message: string;
  signature: string;
  expectedDomain: string;
  expectedChainId: string;
  nowMs?: number;
}): SiwsCheck {
  const fields = parseSiwsMessage(input.message);
  if (!fields) return { ok: false, error: "Malformed sign-in message." };
  if (fields.domain !== input.expectedDomain) return { ok: false, error: "Sign-in message is for another domain." };
  if (fields.chainId !== input.expectedChainId) return { ok: false, error: "Sign-in message is for another network." };

  const issued = Date.parse(fields.issuedAt);
  const now = input.nowMs ?? Date.now();
  if (!Number.isFinite(issued)) return { ok: false, error: "Invalid issued-at time." };
  if (issued > now + FUTURE_SKEW_SECONDS * 1000) return { ok: false, error: "Sign-in message is from the future." };
  if (now - issued > NONCE_TTL_SECONDS * 1000) return { ok: false, error: "Sign-in message expired." };

  const publicKey = decodeBase58(fields.address, 32);
  if (!publicKey) return { ok: false, error: "Invalid wallet address." };
  const signature = decodeBase58(input.signature, 64);
  if (!signature) return { ok: false, error: "Invalid signature encoding." };

  let valid = false;
  try {
    valid = ed25519.verify(signature, new TextEncoder().encode(input.message), publicKey);
  } catch {
    valid = false;
  }
  if (!valid) return { ok: false, error: "Signature does not match wallet." };
  return { ok: true, fields };
}

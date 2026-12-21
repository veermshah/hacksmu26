import { PublicKey, type TransactionInstruction } from "@solana/web3.js";
import { randomBytes } from "node:crypto";
import { createSolanaConnection } from "../../../lib/solana/connection";
import { deriveMarketPda } from "../../../lib/solana/pdas";
import { buildTransaction, serializePartial } from "../../../lib/solana/transactions";
import { createReadSupabaseClient } from "../../supabase/server";
import { loadFeePayer } from "./sponsor";

/**
 * Server-side transaction assembly for server actions. When the sponsor is configured the
 * sponsor is fee payer and rent payer and the client sends the user-signed transaction to
 * /api/tx/sponsor; otherwise the user's wallet pays and sends it itself.
 */

export interface BuiltTransaction {
  /** base64 legacy transaction, unsigned; the user's wallet signs it. */
  transaction: string;
  /** true: POST it to /api/tx/sponsor after signing. false: the wallet sends it. */
  sponsored: boolean;
}

export function payerFor(wallet: PublicKey): { payer: PublicKey; sponsored: boolean } {
  const sponsor = loadFeePayer();
  return sponsor ? { payer: sponsor.publicKey, sponsored: true } : { payer: wallet, sponsored: false };
}

export async function assemble(
  instructions: TransactionInstruction[],
  payer: { payer: PublicKey; sponsored: boolean },
): Promise<BuiltTransaction> {
  const tx = await buildTransaction(createSolanaConnection(), instructions, payer.payer);
  return { transaction: serializePartial(tx), sponsored: payer.sponsored };
}

/** Market address for a slug: the cached address, or the PDA of the slug, or the slug itself if it is an address. */
export async function resolveMarketAddress(slug: string): Promise<PublicKey> {
  const db = createReadSupabaseClient();
  if (db) {
    const { data } = await db.from("markets").select("address").eq("slug", slug).maybeSingle();
    const address = (data as { address: string | null } | null)?.address;
    if (address) return new PublicKey(address);
  }
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(slug)) {
    try {
      return new PublicKey(slug);
    } catch {
      // not an address; fall through
    }
  }
  return deriveMarketPda(slug);
}

export function slugify(text: string, maxLength = 48): string {
  const base = text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLength)
    .replace(/-+$/g, "");
  return base.length >= 2 ? base : "market";
}

/** Short random suffix so slugs are unique and not guessable before creation. */
export function randomSuffix(length = 5): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(length);
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join("");
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

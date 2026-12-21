import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminSupabaseClient } from "../../supabase/server";
import { NONCE_TTL_SECONDS } from "./siws-verify";

/** One-time SIWS nonces. Only a hash is stored; consuming deletes it. */
export interface NonceStore {
  save(nonceHash: string, expiresAtMs: number): Promise<void>;
  /** Atomically removes the nonce; true only if it existed and had not expired. */
  consume(nonceHash: string, nowMs: number): Promise<boolean>;
}

export function hashNonce(nonce: string): string {
  return bytesToHex(sha256(new TextEncoder().encode(nonce)));
}

export class MemoryNonceStore implements NonceStore {
  private readonly entries = new Map<string, number>();
  constructor(private readonly maxEntries = 50_000) {}

  async save(nonceHash: string, expiresAtMs: number) {
    if (this.entries.size >= this.maxEntries) {
      const now = Date.now();
      for (const [k, exp] of this.entries) if (exp <= now) this.entries.delete(k);
      if (this.entries.size >= this.maxEntries) {
        const oldest = this.entries.keys().next().value;
        if (oldest) this.entries.delete(oldest);
      }
    }
    this.entries.set(nonceHash, expiresAtMs);
  }

  async consume(nonceHash: string, nowMs: number) {
    const exp = this.entries.get(nonceHash);
    if (exp === undefined) return false;
    this.entries.delete(nonceHash);
    return exp > nowMs;
  }
}

export class SupabaseNonceStore implements NonceStore {
  constructor(private readonly client: SupabaseClient) {}

  async save(nonceHash: string, expiresAtMs: number) {
    const { error } = await this.client
      .from("auth_nonces")
      .insert({ nonce_hash: nonceHash, expires_at: new Date(expiresAtMs).toISOString() });
    if (error) throw new Error(`Failed to store nonce: ${error.message}`);
    // Opportunistic cleanup; failures are harmless.
    await this.client.from("auth_nonces").delete().lt("expires_at", new Date().toISOString());
  }

  async consume(nonceHash: string, nowMs: number) {
    const { data, error } = await this.client
      .from("auth_nonces")
      .delete()
      .eq("nonce_hash", nonceHash)
      .gt("expires_at", new Date(nowMs).toISOString())
      .select("nonce_hash");
    if (error) throw new Error(`Failed to consume nonce: ${error.message}`);
    return Array.isArray(data) && data.length === 1;
  }
}

const memoryStore = new MemoryNonceStore();

export function getNonceStore(): NonceStore {
  const admin = createAdminSupabaseClient();
  if (admin) return new SupabaseNonceStore(admin);
  if (process.env.NODE_ENV === "production") {
    console.warn("[auth] Supabase service role not configured; SIWS nonces are kept in memory (single instance only).");
  }
  return memoryStore;
}

export async function issueNonce(store: NonceStore = getNonceStore(), nowMs = Date.now()) {
  const nonce = randomBytes(16).toString("hex");
  const expiresAtMs = nowMs + NONCE_TTL_SECONDS * 1000;
  await store.save(hashNonce(nonce), expiresAtMs);
  return { nonce, expiresAt: new Date(expiresAtMs).toISOString() };
}

export async function consumeNonce(nonce: string, store: NonceStore = getNonceStore(), nowMs = Date.now()) {
  if (!/^[0-9a-f]{32}$/.test(nonce)) return false;
  return store.consume(hashNonce(nonce), nowMs);
}

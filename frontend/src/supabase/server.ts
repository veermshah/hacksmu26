import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Supabase is a read cache in prod-v2 (the chain is the ledger). Two clients:
 * - read client (anon key): subject to RLS, public select on cache tables only.
 * - admin client (service role): used by the indexer, nonce store, rate limiter and
 *   organizer metadata writes. Never import this into client components.
 */

let readClient: SupabaseClient | null | undefined;
let adminClient: SupabaseClient | null | undefined;

function supabaseUrl(): string | undefined {
  return process.env.NEXT_PUBLIC_SUPABASE_URL || undefined;
}

export function isSupabaseConfigured(): boolean {
  return Boolean(supabaseUrl() && (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY));
}

export function createReadSupabaseClient(): SupabaseClient | null {
  if (readClient !== undefined) return readClient;
  const url = supabaseUrl();
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  readClient = url && anon ? createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  return readClient;
}

export function createAdminSupabaseClient(): SupabaseClient | null {
  if (adminClient !== undefined) return adminClient;
  const url = supabaseUrl();
  const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
  adminClient = url && serviceRole
    ? createClient(url, serviceRole, { auth: { persistSession: false, autoRefreshToken: false } })
    : null;
  return adminClient;
}

/** Test hook. */
export function resetSupabaseClientsForTests() {
  readClient = undefined;
  adminClient = undefined;
}

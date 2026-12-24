import { PublicKey } from "@solana/web3.js";
import { getOnchainRole } from "../../../lib/solana/program";
import { isProgramConfigured } from "../../../lib/solana/program-id";
import { createReadSupabaseClient } from "../../supabase/server";

export type AppRole = "admin" | "organizer" | "player";

const TTL_MS = 60_000;
const cache = new Map<string, { role: AppRole; at: number }>();

/** Authoritative role from chain accounts (Config.admin, Organizer.active). */
export async function getRoleOnchain(wallet: string): Promise<AppRole> {
  if (!isProgramConfigured()) return "player";
  const { admin, organizer } = await getOnchainRole(new PublicKey(wallet));
  return admin ? "admin" : organizer ? "organizer" : "player";
}

/**
 * Role for display and routing (cached 60 s; reads the Supabase cache first, then the chain).
 * Authorization for writes uses getRoleOnchain, never this.
 */
export async function getRoleCached(wallet: string): Promise<AppRole> {
  const hit = cache.get(wallet);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.role;
  let role: AppRole = "player";
  try {
    const db = createReadSupabaseClient();
    if (db) {
      const [{ data: config }, { data: org }] = await Promise.all([
        db.from("program_config").select("admin").maybeSingle(),
        db.from("organizers").select("active").eq("wallet", wallet).maybeSingle(),
      ]);
      if (config || org) {
        role = config?.admin === wallet ? "admin" : org?.active ? "organizer" : "player";
      } else {
        role = await getRoleOnchain(wallet);
      }
    } else {
      role = await getRoleOnchain(wallet);
    }
  } catch (error) {
    console.warn("[roles] lookup failed:", error instanceof Error ? error.message : error);
    return hit?.role ?? "player";
  }
  cache.set(wallet, { role, at: Date.now() });
  if (cache.size > 10_000) cache.delete(cache.keys().next().value!);
  return role;
}

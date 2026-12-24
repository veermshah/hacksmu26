import { createAdminSupabaseClient } from "../../supabase/server";

/** register_user is sponsored at most once per wallet (spec "Gasless"). */
const memory = new Set<string>();

/** Claims the one sponsored registration for `wallet`. False if it was already used. */
export async function claimSponsoredRegistration(wallet: string): Promise<boolean> {
  const admin = createAdminSupabaseClient();
  if (admin) {
    const { error } = await admin.from("sponsored_registrations").insert({ wallet });
    if (!error) return true;
    if (error.code === "23505") return false; // unique violation
    console.warn("[sponsor] registration ledger unavailable, using memory:", error.message);
  }
  if (memory.has(wallet)) return false;
  memory.add(wallet);
  return true;
}

/** Releases a claim when the transaction never landed. */
export async function releaseSponsoredRegistration(wallet: string): Promise<void> {
  memory.delete(wallet);
  const admin = createAdminSupabaseClient();
  if (admin) await admin.from("sponsored_registrations").delete().eq("wallet", wallet);
}

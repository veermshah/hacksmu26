import { PublicKey } from "@solana/web3.js";
import { fetchUserAccount } from "../../../lib/solana/program";
import { isProgramConfigured } from "../../../lib/solana/program-id";
import { createReadSupabaseClient } from "../../supabase/server";

/** Display name, balance (whole credits) and registration for the session endpoint. */
export async function getViewerProfile(wallet: string) {
  let displayName: string | null = null;
  let balance: number | null = null;
  let registered = false;
  const db = createReadSupabaseClient();
  if (db) {
    const { data } = await db.from("user_accounts").select("display_name, balance").eq("wallet", wallet).maybeSingle();
    const row = data as { display_name: string | null; balance: string } | null;
    if (row) {
      displayName = row.display_name;
      balance = Number(row.balance) / 1_000_000;
      registered = true;
    }
  }
  if (isProgramConfigured()) {
    try {
      const account = await fetchUserAccount(new PublicKey(wallet));
      registered = Boolean(account);
      balance = account ? Number(account.balance) / 1_000_000 : null;
    } catch {
      // keep cached values
    }
  }
  return { displayName, balance, registered };
}

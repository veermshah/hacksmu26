import type { Idl } from "@coral-xyz/anchor";
import {
  fetchMarketDetailsFromChain,
  fetchUserPositionsFromChain,
} from "../../lib/solana/program";

export async function syncMarketToSupabase(marketSlug: string, idl?: Idl): Promise<{ synced: boolean; reason?: string }> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return { synced: false, reason: "Missing Supabase env vars" };
  }

  const market = await fetchMarketDetailsFromChain(marketSlug, idl);
  if (!market) {
    return { synced: false, reason: "Market not found on-chain" };
  }

  // TODO: Wire to your preferred Supabase client and schema.
  // Supabase is indexing/cache only. Trading source of truth remains on-chain.
  return { synced: true };
}

export async function syncPortfolioToSupabase(
  walletAddress: string,
  idl?: Idl,
): Promise<{ synced: boolean; reason?: string }> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return { synced: false, reason: "Missing Supabase env vars" };
  }

  await fetchUserPositionsFromChain(walletAddress, idl);

  // TODO: Wire to your preferred Supabase client and schema.
  // Supabase is indexing/cache only. Trading source of truth remains on-chain.
  return { synced: true };
}

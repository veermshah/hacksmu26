import { cache } from "react";
import { PublicKey } from "@solana/web3.js";
import { fetchAllMarkets, fetchMarketByAddress, fetchMarketBySlug } from "../../lib/solana/program";
import { isProgramConfigured } from "../../lib/solana/program-id";
import type { MarketDetail, MarketStatus, MarketSummary } from "@/types/app";
import {
  MARKET_COLUMNS,
  TRADE_COLUMNS,
  detailFromAccount,
  detailFromRow,
  displayNames,
  likePattern,
  looksLikeAddress,
  readDb,
  summaryFromAccount,
  summaryFromRow,
  tradeFromRow,
  type MarketRow,
  type TradeRow,
} from "./_shared";

/**
 * Markets from the Supabase read cache, or straight from chain accounts when Supabase
 * is not configured (then slugs are market addresses and events are unavailable).
 */

const LIST_LIMIT = 200;
const RECENT_TRADES = 100;

const STATUS_ORDER: Record<MarketStatus, number> = { open: 0, closed: 1, resolved: 2 };

function sortMarkets(list: MarketSummary[]): MarketSummary[] {
  return list.sort(
    (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.volume - a.volume || a.closeTime.localeCompare(b.closeTime),
  );
}

export const listMarkets = cache(async function listMarkets(
  filter: { eventSlug?: string; status?: MarketStatus; q?: string } = {},
): Promise<MarketSummary[]> {
  const db = readDb();
  if (db) {
    let query = db.from("markets").select(MARKET_COLUMNS).neq("status", "pending").limit(LIST_LIMIT);
    if (filter.eventSlug) {
      const { data: event } = await db.from("events").select("id").eq("slug", filter.eventSlug).maybeSingle();
      if (!event) return [];
      query = query.eq("event_id", (event as { id: string }).id);
    }
    if (filter.status) query = query.eq("status", filter.status);
    if (filter.q?.trim()) query = query.ilike("question", likePattern(filter.q.trim().slice(0, 100)));
    const { data, error } = await query.order("total_volume", { ascending: false });
    if (error) throw new Error(`listMarkets: ${error.message}`);
    return sortMarkets(((data ?? []) as unknown as MarketRow[]).map(summaryFromRow));
  }

  if (!isProgramConfigured() || filter.eventSlug) return [];
  const accounts = await fetchAllMarkets();
  const needle = filter.q?.trim().toLowerCase();
  return sortMarkets(
    accounts
      .map(({ pubkey, account }) => summaryFromAccount(pubkey.toBase58(), account))
      .filter((m) => (!filter.status || m.status === filter.status) && (!needle || m.question.toLowerCase().includes(needle))),
  ).slice(0, LIST_LIMIT);
});

export const getMarket = cache(async function getMarket(slug: string): Promise<MarketDetail | null> {
  if (!slug || slug.length > 128) return null;
  const db = readDb();
  if (db) {
    let { data } = await db.from("markets").select(MARKET_COLUMNS).eq("slug", slug).neq("status", "pending").maybeSingle();
    if (!data && looksLikeAddress(slug)) {
      ({ data } = await db.from("markets").select(MARKET_COLUMNS).eq("address", slug).neq("status", "pending").maybeSingle());
    }
    if (!data) return null;
    const row = data as unknown as MarketRow;
    let trades: TradeRow[] = [];
    if (row.address) {
      const res = await db
        .from("trades")
        .select(TRADE_COLUMNS)
        .eq("market_address", row.address)
        .in("side", ["buy", "sell"])
        .order("block_time", { ascending: false })
        .limit(RECENT_TRADES);
      trades = (res.data ?? []) as TradeRow[];
    }
    const names = await displayNames(trades.map((t) => t.wallet));
    const recent = trades.flatMap((t) => tradeFromRow(t, row.slug, names.get(t.wallet) ?? null) ?? []);
    return detailFromRow(row, recent);
  }

  if (!isProgramConfigured()) return null;
  try {
    const account =
      (await fetchMarketBySlug(slug)) ?? (looksLikeAddress(slug) ? await fetchMarketByAddress(new PublicKey(slug)) : null);
    return account ? detailFromAccount(slug, account) : null;
  } catch {
    return null;
  }
});

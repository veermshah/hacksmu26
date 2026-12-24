import type { MarketAccount } from "../../lib/solana/accounts";
import { pricesMicro } from "@/lib/lmsr";
import { createReadSupabaseClient } from "@/supabase/server";
import type { MarketDetail, MarketStatus, MarketSummary, TradeRecord } from "@/types/app";

/**
 * Shared helpers for src/data/*. The UI receives whole credits / whole shares as plain
 * numbers; on-chain micro units (6 decimals) are converted here, at the boundary.
 */

export const readDb = createReadSupabaseClient;

/** micro-units (bigint, numeric string or number) -> whole credits/shares. */
export function credits(value: bigint | string | number | null | undefined): number {
  if (value === null || value === undefined || value === "") return 0;
  const big = typeof value === "bigint" ? value : BigInt(typeof value === "number" ? Math.trunc(value) : String(value).split(".")[0]);
  const whole = big / 1_000_000n;
  const frac = big % 1_000_000n;
  return Number(whole) + Number(frac) / 1_000_000;
}

export function microPriceToNumber(value: bigint | string | number): number {
  return Number(value) / 1_000_000;
}

export function asStatus(value: string): MarketStatus {
  return value === "closed" || value === "resolved" ? value : "open";
}

export function isoFromUnix(seconds: bigint | number | null | undefined): string {
  return seconds === null || seconds === undefined ? new Date(0).toISOString() : new Date(Number(seconds) * 1000).toISOString();
}

/** Base58 check for "slug is actually a market address" fallbacks. */
export function looksLikeAddress(value: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);
}

export interface MarketRow {
  slug: string;
  address: string | null;
  question: string;
  rules: string | null;
  resolution_source: string | null;
  outcome_labels: string[];
  liquidity_b: string | null;
  q: string[];
  prices: (string | number)[];
  pool: string;
  total_volume: string;
  traders: number;
  close_time: string | null;
  status: string;
  winning_outcome: number | null;
  events: { slug: string } | null;
}

export const MARKET_COLUMNS =
  "slug, address, question, rules, resolution_source, outcome_labels, liquidity_b, q, prices, pool, total_volume, traders, close_time, status, winning_outcome, events(slug)";

function pricesFor(labels: string[], storedMicro: (string | number)[], b: string | null, q: string[]): number[] {
  if (storedMicro.length === labels.length) return storedMicro.map(microPriceToNumber);
  try {
    if (b && q.length === labels.length) return pricesMicro(BigInt(b), q.map(BigInt)).map(microPriceToNumber);
  } catch {
    // fall through to uniform
  }
  return labels.map(() => 1 / Math.max(1, labels.length));
}

export function summaryFromRow(row: MarketRow): MarketSummary {
  const prices = pricesFor(row.outcome_labels, row.prices ?? [], row.liquidity_b, row.q ?? []);
  return {
    slug: row.slug,
    question: row.question,
    eventSlug: row.events?.slug ?? null,
    status: asStatus(row.status),
    closeTime: row.close_time ?? new Date(0).toISOString(),
    outcomes: row.outcome_labels.map((label, index) => ({ index, label, price: prices[index] ?? 0 })),
    volume: credits(row.total_volume),
    traders: row.traders ?? 0,
    winningOutcome: row.winning_outcome,
  };
}

export function detailFromRow(row: MarketRow, recentTrades: TradeRecord[]): MarketDetail {
  return {
    ...summaryFromRow(row),
    liquidityB: credits(row.liquidity_b),
    q: (row.q ?? []).map(credits),
    pool: credits(row.pool),
    winningOutcome: row.winning_outcome,
    rules: row.rules ?? "",
    resolutionSource: row.resolution_source ?? "",
    recentTrades,
  };
}

export function summaryFromAccount(slug: string, m: MarketAccount, eventSlug: string | null = null): MarketSummary {
  let prices: number[];
  try {
    prices = pricesMicro(m.liquidityB, m.q).map(microPriceToNumber);
  } catch {
    prices = m.outcomeLabels.map(() => 1 / m.outcomeLabels.length);
  }
  return {
    slug,
    question: m.question,
    eventSlug,
    status: m.status,
    closeTime: isoFromUnix(m.closeTime),
    outcomes: m.outcomeLabels.map((label, index) => ({ index, label, price: prices[index] ?? 0 })),
    volume: credits(m.totalVolume),
    traders: 0,
    winningOutcome: m.winningOutcome,
  };
}

export function detailFromAccount(slug: string, m: MarketAccount): MarketDetail {
  return {
    ...summaryFromAccount(slug, m),
    liquidityB: credits(m.liquidityB),
    q: m.q.map(credits),
    pool: credits(m.pool),
    winningOutcome: m.winningOutcome,
    rules: "",
    resolutionSource: "",
    recentTrades: [],
  };
}

export interface TradeRow {
  signature: string;
  event_index: number;
  block_time: string | null;
  market_address: string;
  wallet: string;
  outcome: number;
  side: string;
  shares: string;
  amount: string;
  q_after: string[] | null;
}

export const TRADE_COLUMNS = "signature, event_index, block_time, market_address, wallet, outcome, side, shares, amount, q_after";

/** Claims are not trades (TradeSide is buy | sell), so they are dropped here. */
export function tradeFromRow(row: TradeRow, marketSlug: string, displayName: string | null): TradeRecord | null {
  if ((row.side !== "buy" && row.side !== "sell") || !row.block_time) return null;
  return {
    signature: row.signature,
    marketSlug,
    wallet: row.wallet,
    displayName,
    outcome: row.outcome,
    side: row.side,
    shares: credits(row.shares),
    amount: credits(row.amount),
    qAfter: (row.q_after ?? []).map(credits),
    timestamp: row.block_time,
  };
}

/** wallet -> display name for a set of wallets (missing names are omitted). */
export async function displayNames(wallets: string[]): Promise<Map<string, string>> {
  const db = readDb();
  const out = new Map<string, string>();
  const unique = [...new Set(wallets)];
  if (!db || unique.length === 0) return out;
  const { data } = await db.from("user_accounts").select("wallet, display_name").in("wallet", unique.slice(0, 500));
  for (const row of (data ?? []) as { wallet: string; display_name: string | null }[]) {
    if (row.display_name) out.set(row.wallet, row.display_name);
  }
  return out;
}

/** Escapes LIKE wildcards and PostgREST filter separators in user search input. */
export function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`).replace(/[,()]/g, " ").trim()}%`;
}

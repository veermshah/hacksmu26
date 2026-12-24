import { cache } from "react";
import { PublicKey } from "@solana/web3.js";
import type { MarketAccount, PositionAccount } from "../../lib/solana/accounts";
import { fetchMarketByAddress, fetchPositionsByOwner, fetchUserAccount } from "../../lib/solana/program";
import { isProgramConfigured } from "../../lib/solana/program-id";
import { pricesMicro } from "@/lib/lmsr";
import type { MarketStatus, Portfolio, PortfolioHistoryItem, PortfolioPosition } from "@/types/app";
import { TRADE_COLUMNS, asStatus, credits, looksLikeAddress, microPriceToNumber, readDb, tradeFromRow, type TradeRow } from "./_shared";

/**
 * A wallet's balance and positions come from chain accounts (authoritative and fresh right
 * after a trade); market metadata and history come from the read cache. If the chain read
 * fails, cached balance/positions are used instead.
 */

interface MarketInfo {
  slug: string;
  question: string;
  labels: string[];
  status: MarketStatus;
  winningOutcome: number | null;
  prices: number[];
}

interface PositionInput {
  marketAddress: string;
  shares: bigint[];
  costBasis: bigint;
  claimed: boolean;
}

/**
 * One row per outcome held. The program tracks cost basis per market, so it is split
 * across outcomes in proportion to shares held (display only).
 */
export function positionsFor(input: PositionInput, market: MarketInfo): PortfolioPosition[] {
  const totalShares = input.shares.reduce((a, s) => a + s, 0n);
  const out: PortfolioPosition[] = [];
  input.shares.forEach((micro, outcome) => {
    if (micro <= 0n) return;
    const shares = credits(micro);
    const costBasis = totalShares > 0n ? credits((input.costBasis * micro) / totalShares) : 0;
    const resolved = market.status === "resolved";
    const won = resolved && market.winningOutcome === outcome;
    out.push({
      marketSlug: market.slug,
      question: market.question,
      status: market.status,
      outcome,
      outcomeLabel: market.labels[outcome] ?? `Outcome ${outcome + 1}`,
      shares,
      costBasis,
      currentValue: resolved ? (won && !input.claimed ? shares : 0) : shares * (market.prices[outcome] ?? 0),
      claimable: won && !input.claimed ? shares : 0,
      won: resolved ? won : null,
      claimed: input.claimed,
    });
  });
  return out;
}

/**
 * Active: still trading, awaiting a result, or a winner not yet claimed. Settled: resolved
 * and done (claimed winners and losing outcomes), kept so a claim leaves a record.
 */
export function splitPositions<T extends Pick<PortfolioPosition, "status" | "shares" | "claimable">>(positions: T[]) {
  const active: T[] = [];
  const settled: T[] = [];
  for (const p of positions) {
    if (p.status === "resolved" && p.claimable === 0) settled.push(p);
    else if (p.shares > 0) active.push(p);
  }
  return { active, settled };
}

/** One portfolio history row from the trades cache: a buy, a sell or a claim. */
export function historyItemFromRow(
  row: TradeRow,
  info: Pick<MarketInfo, "slug" | "question" | "labels"> | undefined,
): PortfolioHistoryItem | null {
  const marketSlug = info?.slug ?? row.market_address;
  const labels = {
    question: info?.question ?? "",
    outcomeLabel: info?.labels[row.outcome] ?? `Outcome ${row.outcome + 1}`,
  };
  if (row.side === "claim") {
    if (!row.block_time) return null;
    return {
      signature: row.signature,
      marketSlug,
      wallet: row.wallet,
      displayName: null,
      outcome: row.outcome,
      side: "claim",
      shares: credits(row.shares),
      amount: credits(row.amount),
      qAfter: [],
      timestamp: row.block_time,
      ...labels,
    };
  }
  const record = tradeFromRow(row, marketSlug, null);
  return record ? { ...record, ...labels } : null;
}

function infoFromAccount(slug: string, m: MarketAccount): MarketInfo {
  let prices: number[] = [];
  try {
    prices = pricesMicro(m.liquidityB, m.q).map(microPriceToNumber);
  } catch {
    prices = [];
  }
  return { slug, question: m.question, labels: m.outcomeLabels, status: m.status, winningOutcome: m.winningOutcome, prices };
}

async function marketInfoFromCache(addresses: string[]): Promise<Map<string, MarketInfo>> {
  const db = readDb();
  const out = new Map<string, MarketInfo>();
  if (!db || addresses.length === 0) return out;
  const { data } = await db
    .from("markets")
    .select("address, slug, question, outcome_labels, status, winning_outcome, prices")
    .in("address", [...new Set(addresses)].slice(0, 500));
  for (const r of (data ?? []) as {
    address: string;
    slug: string;
    question: string;
    outcome_labels: string[];
    status: string;
    winning_outcome: number | null;
    prices: (string | number)[];
  }[]) {
    out.set(r.address, {
      slug: r.slug,
      question: r.question,
      labels: r.outcome_labels,
      status: asStatus(r.status),
      winningOutcome: r.winning_outcome,
      prices: (r.prices ?? []).map(microPriceToNumber),
    });
  }
  return out;
}

async function fromChain(wallet: PublicKey) {
  const [user, positions] = await Promise.all([fetchUserAccount(wallet), fetchPositionsByOwner(wallet)]);
  return { balance: user?.balance ?? 0n, positions: positions.map((p) => p.account) };
}

async function fromCache(wallet: string) {
  const db = readDb();
  if (!db) return null;
  const [{ data: user }, { data: positions }] = await Promise.all([
    db.from("user_accounts").select("balance").eq("wallet", wallet).maybeSingle(),
    db.from("positions").select("market_address, shares, cost_basis, claimed").eq("owner_wallet", wallet),
  ]);
  return {
    balance: BigInt((user as { balance: string } | null)?.balance ?? "0"),
    positions: ((positions ?? []) as { market_address: string; shares: string[]; cost_basis: string; claimed: boolean }[]).map(
      (p) => ({ marketAddress: p.market_address, shares: p.shares.map(BigInt), costBasis: BigInt(p.cost_basis), claimed: p.claimed }),
    ),
  };
}

export const getPortfolio = cache(async function getPortfolio(wallet: string): Promise<Portfolio> {
  const empty: Portfolio = { balance: 0, positions: [], history: [] };
  if (!wallet || !looksLikeAddress(wallet)) return empty;
  let owner: PublicKey;
  try {
    owner = new PublicKey(wallet);
  } catch {
    return empty;
  }

  let balance = 0n;
  let positions: PositionInput[] = [];
  let chainPositions: PositionAccount[] | null = null;
  try {
    if (!isProgramConfigured()) throw new Error("program not configured");
    const chain = await fromChain(owner);
    balance = chain.balance;
    chainPositions = chain.positions;
    positions = chain.positions.map((p) => ({
      marketAddress: p.market.toBase58(),
      shares: p.shares,
      costBasis: p.costBasis,
      claimed: p.claimed,
    }));
  } catch {
    const cached = await fromCache(wallet);
    if (cached) ({ balance, positions } = cached);
  }

  const addresses = positions.map((p) => p.marketAddress);
  const infos = await marketInfoFromCache(addresses);
  if (chainPositions) {
    // Markets the cache hasn't seen yet (or no Supabase): read them from chain.
    const missing = addresses.filter((a) => !infos.has(a));
    const accounts = await Promise.all(missing.map((a) => fetchMarketByAddress(new PublicKey(a)).catch(() => null)));
    missing.forEach((a, i) => {
      const m = accounts[i];
      if (m) infos.set(a, infoFromAccount(a, m));
    });
  } else {
    // Cache path: prices may lag, which is fine for display.
  }

  const rows = positions.flatMap((p) => {
    const info = infos.get(p.marketAddress);
    return info ? positionsFor(p, info) : [];
  });

  let history: PortfolioHistoryItem[] = [];
  const db = readDb();
  if (db) {
    const { data } = await db
      .from("trades")
      .select(TRADE_COLUMNS)
      .eq("wallet", wallet)
      .in("side", ["buy", "sell", "claim"])
      .order("block_time", { ascending: false })
      .limit(100);
    const trades = (data ?? []) as TradeRow[];
    const tradeMarkets = await marketInfoFromCache(trades.map((t) => t.market_address));
    history = trades.flatMap((t) => historyItemFromRow(t, tradeMarkets.get(t.market_address)) ?? []);
  }

  return { balance: credits(balance), positions: rows, history };
});

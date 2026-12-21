import { cache } from "react";
import { fetchAllUserAccounts } from "../../lib/solana/program";
import { isProgramConfigured } from "../../lib/solana/program-id";
import type { LeaderboardRow } from "@/types/app";
import { credits, microPriceToNumber, readDb } from "./_shared";

/**
 * Global board: ranked by balance; pnl is UserAccount.realized_pnl (credits in minus out
 * across all trades and claims, which equals balance minus the signup grant).
 * Event board: players who traded in the event's markets, ranked by event pnl =
 * sells + claims - buys in those markets + current value of shares still held there.
 */

const LIMIT = 100;

interface UserRow {
  wallet: string;
  display_name: string | null;
  balance: string;
  realized_pnl: string;
}

export interface EventPnlInput {
  trades: { wallet: string; side: string; amount: bigint }[];
  holdings: { wallet: string; shares: bigint[]; claimed: boolean; prices: number[]; status: string; winningOutcome: number | null }[];
}

/** Event pnl per wallet, in credits. Pure, for tests. */
export function eventPnl({ trades, holdings }: EventPnlInput): Map<string, number> {
  const flows = new Map<string, bigint>();
  for (const t of trades) {
    const delta = t.side === "buy" ? -t.amount : t.amount;
    flows.set(t.wallet, (flows.get(t.wallet) ?? 0n) + delta);
  }
  const pnl = new Map<string, number>();
  for (const [wallet, flow] of flows) pnl.set(wallet, flow < 0n ? -credits(-flow) : credits(flow));
  for (const h of holdings) {
    let value = 0;
    h.shares.forEach((s, i) => {
      if (s <= 0n) return;
      if (h.status === "resolved") {
        if (i === h.winningOutcome && !h.claimed) value += credits(s);
      } else {
        value += credits(s) * (h.prices[i] ?? 0);
      }
    });
    if (value !== 0 || pnl.has(h.wallet)) pnl.set(h.wallet, (pnl.get(h.wallet) ?? 0) + value);
  }
  return pnl;
}

function signedCredits(value: string | bigint): number {
  const v = BigInt(value);
  return v < 0n ? -credits(-v) : credits(v);
}

export const getLeaderboard = cache(async function getLeaderboard(
  filter: { eventSlug?: string } = {},
): Promise<LeaderboardRow[]> {
  const db = readDb();

  if (!filter.eventSlug) {
    if (db) {
      const { data, error } = await db
        .from("user_accounts")
        .select("wallet, display_name, balance, realized_pnl")
        .order("balance", { ascending: false })
        .limit(LIMIT);
      if (error) throw new Error(`getLeaderboard: ${error.message}`);
      return ((data ?? []) as UserRow[]).map((r, i) => ({
        rank: i + 1,
        wallet: r.wallet,
        displayName: r.display_name,
        balance: credits(r.balance),
        pnl: signedCredits(r.realized_pnl),
      }));
    }
    if (!isProgramConfigured()) return [];
    const users = await fetchAllUserAccounts();
    return users
      .map((u) => u.account)
      .sort((a, b) => (b.balance > a.balance ? 1 : b.balance < a.balance ? -1 : 0))
      .slice(0, LIMIT)
      .map((u, i) => ({
        rank: i + 1,
        wallet: u.authority.toBase58(),
        displayName: null,
        balance: credits(u.balance),
        pnl: signedCredits(u.realizedPnl),
      }));
  }

  if (!db) return [];
  const { data: event } = await db.from("events").select("id").eq("slug", filter.eventSlug).maybeSingle();
  if (!event) return [];
  const { data: marketRows } = await db
    .from("markets")
    .select("address, prices, status, winning_outcome")
    .eq("event_id", (event as { id: string }).id)
    .neq("status", "pending")
    .not("address", "is", null);
  const markets = (marketRows ?? []) as { address: string; prices: (string | number)[]; status: string; winning_outcome: number | null }[];
  if (markets.length === 0) return [];
  const addresses = markets.map((m) => m.address);
  const byAddress = new Map(markets.map((m) => [m.address, m]));

  const [{ data: tradeRows }, { data: positionRows }] = await Promise.all([
    db.from("trades").select("wallet, side, amount").in("market_address", addresses).limit(50_000),
    db.from("positions").select("market_address, owner_wallet, shares, claimed").in("market_address", addresses).limit(50_000),
  ]);

  const pnl = eventPnl({
    trades: ((tradeRows ?? []) as { wallet: string; side: string; amount: string }[]).map((t) => ({
      wallet: t.wallet,
      side: t.side,
      amount: BigInt(t.amount),
    })),
    holdings: ((positionRows ?? []) as { market_address: string; owner_wallet: string; shares: string[]; claimed: boolean }[]).map((p) => {
      const m = byAddress.get(p.market_address)!;
      return {
        wallet: p.owner_wallet,
        shares: p.shares.map(BigInt),
        claimed: p.claimed,
        prices: (m.prices ?? []).map(microPriceToNumber),
        status: m.status,
        winningOutcome: m.winning_outcome,
      };
    }),
  });

  const ranked = [...pnl.entries()].sort((a, b) => b[1] - a[1]).slice(0, LIMIT);
  const wallets = ranked.map(([w]) => w);
  const { data: users } = wallets.length
    ? await db.from("user_accounts").select("wallet, display_name, balance").in("wallet", wallets)
    : { data: [] };
  const userMap = new Map(((users ?? []) as { wallet: string; display_name: string | null; balance: string }[]).map((u) => [u.wallet, u]));
  return ranked.map(([wallet, value], i) => ({
    rank: i + 1,
    wallet,
    displayName: userMap.get(wallet)?.display_name ?? null,
    balance: credits(userMap.get(wallet)?.balance ?? "0"),
    pnl: Math.round(value * 1_000_000) / 1_000_000,
  }));
});

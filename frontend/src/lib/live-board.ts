import type { MarketStatus } from "@/types/app";

/**
 * Ordering for the big-screen live view (/events/[slug]/live): markets still trading come
 * first (busiest first), then markets whose trading has closed and that wait for the
 * organizer's result, then resolved markets with their result. Finished markets stay on
 * the board so the room can see how each call ended.
 */

export type LiveBoardPhase = "open" | "awaiting" | "resolved";

interface BoardMarket {
  status: MarketStatus;
  closeTime: string;
  volume: number;
}

const PHASE_ORDER: Record<LiveBoardPhase, number> = { open: 0, awaiting: 1, resolved: 2 };

export function liveBoardPhase(market: Pick<BoardMarket, "status" | "closeTime">, now = Date.now()): LiveBoardPhase {
  if (market.status === "resolved") return "resolved";
  if (market.status === "closed") return "awaiting";
  const close = Date.parse(market.closeTime);
  return Number.isFinite(close) && close <= now ? "awaiting" : "open";
}

export function liveBoardMarkets<T extends BoardMarket>(markets: T[], opts: { limit?: number; now?: number } = {}): T[] {
  const now = opts.now ?? Date.now();
  const limit = opts.limit ?? 6;
  return markets
    .map((market, i) => ({ market, i, phase: PHASE_ORDER[liveBoardPhase(market, now)] }))
    .sort((a, b) => a.phase - b.phase || b.market.volume - a.market.volume || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.market);
}

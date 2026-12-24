/**
 * UI-facing types for the prod-v2 data access layer (see docs/prod-v2-spec.md,
 * "Data access layer for the UI"). Amounts (credits, shares, volume, pool,
 * liquidityB, q) are plain numbers in whole credits / whole shares, already
 * scaled down from the on-chain 6-decimal micro units. Times are ISO 8601.
 */

export type MarketStatus = "open" | "closed" | "resolved";

export type TradeSide = "buy" | "sell";

export interface MarketOutcome {
    index: number;
    label: string;
    /** Current LMSR price, 0..1. */
    price: number;
}

export interface MarketSummary {
    slug: string;
    question: string;
    eventSlug: string | null;
    status: MarketStatus;
    closeTime: string;
    outcomes: MarketOutcome[];
    volume: number;
    traders: number;
    /** Index of the winning outcome once resolved, else null. */
    winningOutcome?: number | null;
}

export interface TradeRecord {
    signature: string;
    marketSlug: string;
    wallet: string;
    displayName: string | null;
    outcome: number;
    side: TradeSide;
    shares: number;
    amount: number;
    /** Outcome quantities right after this trade (Traded.q_after). */
    qAfter: number[];
    timestamp: string;
}

export interface MarketDetail extends MarketSummary {
    liquidityB: number;
    q: number[];
    pool: number;
    winningOutcome: number | null;
    rules: string;
    resolutionSource: string;
    recentTrades: TradeRecord[];
}

export interface EventSummary {
    slug: string;
    name: string;
    startsAt: string;
    endsAt: string;
    marketCount: number;
}

export interface EventDetail extends EventSummary {
    organizerWallet: string;
    inviteCode: string | null;
}

export interface PortfolioPosition {
    marketSlug: string;
    question: string;
    status: MarketStatus;
    outcome: number;
    outcomeLabel: string;
    shares: number;
    costBasis: number;
    /** shares * current price while open; payout if resolved. */
    currentValue: number;
    /** Credits claimable now (resolved, winning, not yet claimed). */
    claimable: number;
    /** Once resolved: whether this outcome won. null while the market is open or closed. */
    won: boolean | null;
    /** The market's winnings for this wallet were claimed (Position.claimed). */
    claimed: boolean;
}

/** Portfolio history includes claims (payouts after resolution) alongside buys and sells. */
export type PortfolioHistorySide = TradeSide | "claim";

export interface PortfolioHistoryItem extends Omit<TradeRecord, "side"> {
    /** "claim": shares and amount are both the payout in credits; qAfter is empty. */
    side: PortfolioHistorySide;
    question: string;
    outcomeLabel: string;
}

export interface Portfolio {
    balance: number;
    positions: PortfolioPosition[];
    history: PortfolioHistoryItem[];
}

export interface LeaderboardRow {
    rank: number;
    wallet: string;
    displayName: string | null;
    balance: number;
    pnl: number;
}

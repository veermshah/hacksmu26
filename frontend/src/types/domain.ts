export type UserRole = "user" | "admin";
export type MarketStatus =
    | "draft"
    | "pending_attestation"
    | "upcoming"
    | "active"
    | "closed"
    | "resolved"
    | "cancelled";
export type MarketType = "binary" | "multi";
export type TradeSide = "buy";

export interface AppUser {
    id: string;
    wallet_address: string;
    username: string;
    avatar_url: string | null;
    role: UserRole;
    created_at: string;
    updated_at: string;
}

export interface UserBalance {
    id: string;
    user_id: string;
    balance: number;
    updated_at: string;
}

export interface Market {
    id: string;
    title: string;
    slug: string;
    description: string;
    market_type: MarketType;
    resolution_source: string;
    resolution_rules: string;
    status: MarketStatus;
    close_time: string;
    resolved_at: string | null;
    created_by: string;
    resolver_user_id: string | null;
    creator_attestation_accepted: boolean;
    resolver_attestation_accepted: boolean;
    creator_attested_at: string | null;
    resolver_attested_at: string | null;
    resolved_by: string | null;
    dispute_window_minutes: number;
    onchain_market_id: string | null;
    created_at: string;
    updated_at: string;
}

export interface MarketOutcome {
    id: string;
    market_id: string;
    label: string;
    symbol: string;
    current_price: number;
    volume: number;
    is_winner: boolean | null;
    created_at: string;
}

export interface Trade {
    id: string;
    user_id: string;
    market_id: string;
    outcome_id: string;
    side: TradeSide;
    quantity: number;
    price: number;
    total_cost: number;
    tx_signature: string | null;
    created_at: string;
}

export interface Position {
    id: string;
    user_id: string;
    market_id: string;
    outcome_id: string;
    quantity: number;
    avg_cost: number;
    unrealized_pnl: number;
    realized_pnl: number;
    updated_at: string;
}

export interface MarketResolution {
    id: string;
    market_id: string;
    resolved_by: string;
    winning_outcome_id: string | null;
    resolution_notes: string;
    resolution_source_url: string;
    created_at: string;
}

export interface ActivityEvent {
    id: string;
    user_id: string | null;
    market_id: string | null;
    event_type: string;
    metadata: Record<string, unknown>;
    created_at: string;
}

export interface LeaderboardRow {
    user_id: string;
    username: string;
    wallet_address: string;
    total_returns: number;
    markets_participated: number;
}

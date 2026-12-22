import {
    ActivityEvent,
    AppUser,
    LeaderboardRow,
    Market,
    MarketResolution,
    MarketOutcome,
    Position,
    Trade,
    UserBalance,
} from "@/types/domain";
import {
    mockActivity,
    mockBalances,
    mockLeaderboard,
    mockMarkets,
    mockOutcomes,
    mockPositions,
    mockTrades,
    mockUsers,
} from "@/lib/mock-data";
import { withDerivedMarketStatus } from "@/lib/market-status";
import { createServerSupabaseClient } from "@/supabase/server";
import { PublicKey } from "@solana/web3.js";
import { createSolanaConnection } from "../../lib/solana/connection";

type DashboardData = {
    markets: Market[];
    outcomes: MarketOutcome[];
    /** True when these are the built-in sample markets, not database rows. */
    isSample?: boolean;
};

export type ProgramTransaction = {
    signature: string;
    blockTime: number | null;
    error: boolean;
};

export type ProgramTransactionPage = {
    transactions: ProgramTransaction[];
    nextCursor: string | null;
};

export async function getProgramTransactionsPage(
    cursor?: string,
    limit = 25,
): Promise<ProgramTransactionPage> {
    const programId = process.env.NEXT_PUBLIC_HACKODDS_PROGRAM_ID;
    if (!programId) {
        return { transactions: [], nextCursor: null };
    }

    try {
        const account = new PublicKey(programId);
        const connection = createSolanaConnection();
        const boundedLimit = Math.max(1, Math.min(limit, 100));
        const signatures = await connection.getSignaturesForAddress(account, {
            before: cursor,
            limit: boundedLimit,
        });

        const transactions = signatures.map((entry) => ({
            signature: entry.signature,
            blockTime: entry.blockTime ?? null,
            error: entry.err !== null,
        }));

        const nextCursor =
            signatures.length === boundedLimit
                ? signatures[signatures.length - 1]?.signature ?? null
                : null;

        return { transactions, nextCursor };
    } catch {
        return { transactions: [], nextCursor: null };
    }
}

export async function getUsers(): Promise<AppUser[]> {
    const supabase = await createServerSupabaseClient();
    if (!supabase) return mockUsers;

    const { data } = await supabase.from("users").select("*");
    return (data as AppUser[]) ?? mockUsers;
}

function sampleDashboard(): DashboardData {
    return {
        markets: mockMarkets.map((market) => withDerivedMarketStatus(market)),
        outcomes: mockOutcomes,
        isSample: true,
    };
}

function sampleMarketBySlug(slug: string) {
    const market = mockMarkets.find((m) => m.slug === slug) ?? null;
    return {
        market: market ? withDerivedMarketStatus(market) : null,
        outcomes: market
            ? mockOutcomes.filter((o) => o.market_id === market.id)
            : [],
        trades: market
            ? mockTrades.filter((t) => t.market_id === market.id)
            : [],
    };
}

/** PostgREST's code for "no row matched"; any other error means the database could not answer. */
const NO_ROWS = "PGRST116";

export async function getDashboardData(): Promise<DashboardData> {
    const supabase = await createServerSupabaseClient();
    if (!supabase) return sampleDashboard();

    const [{ data: markets }, { data: outcomes }] = await Promise.all([
        supabase
            .from("markets")
            .select("*")
            .order("created_at", { ascending: false }),
        supabase
            .from("market_outcomes")
            .select("*")
            .order("created_at", { ascending: true }),
    ]);

    if (!markets) return sampleDashboard();

    return {
        markets: (markets as Market[]).map((market) =>
            withDerivedMarketStatus(market),
        ),
        outcomes: (outcomes as MarketOutcome[]) ?? [],
    };
}

export async function getMarketBySlug(slug: string): Promise<{
    market: Market | null;
    outcomes: MarketOutcome[];
    trades: Trade[];
}> {
    const supabase = await createServerSupabaseClient();
    if (!supabase) return sampleMarketBySlug(slug);

    const { data: market, error } = await supabase
        .from("markets")
        .select("*")
        .eq("slug", slug)
        .single();

    // The markets list shows sample markets when the database is unreachable, so their pages must open too.
    if (error && error.code !== NO_ROWS) return sampleMarketBySlug(slug);

    if (!market) {
        return { market: null, outcomes: [], trades: [] };
    }

    const [{ data: outcomes }, { data: trades }] = await Promise.all([
        supabase.from("market_outcomes").select("*").eq("market_id", market.id),
        supabase
            .from("trades")
            .select("*")
            .eq("market_id", market.id)
            .order("created_at", { ascending: false }),
    ]);

    return {
        market: withDerivedMarketStatus(market as Market),
        outcomes: (outcomes as MarketOutcome[]) ?? [],
        trades: (trades as Trade[]) ?? [],
    };
}

export async function getMarketById(id: string): Promise<Market | null> {
    const supabase = await createServerSupabaseClient();
    if (!supabase) {
        const market = mockMarkets.find((candidate) => candidate.id === id);
        return market ? withDerivedMarketStatus(market) : null;
    }

    const { data } = await supabase
        .from("markets")
        .select("*")
        .eq("id", id)
        .single();
    return data ? withDerivedMarketStatus(data as Market) : null;
}

export async function getMarketResolution(
    marketId: string,
): Promise<MarketResolution | null> {
    const supabase = await createServerSupabaseClient();
    if (!supabase) {
        return null;
    }

    const { data } = await supabase
        .from("market_resolutions")
        .select("*")
        .eq("market_id", marketId)
        .single();

    return (data as MarketResolution) ?? null;
}

export async function getAssignedResolverMarkets(
    resolverUserId: string,
): Promise<DashboardData> {
    const supabase = await createServerSupabaseClient();
    if (!supabase) {
        const markets = mockMarkets
            .filter((market) => market.resolver_user_id === resolverUserId)
            .map((market) => withDerivedMarketStatus(market));
        return {
            markets,
            outcomes: mockOutcomes.filter((outcome) =>
                markets.some((market) => market.id === outcome.market_id),
            ),
        };
    }

    const { data: markets } = await supabase
        .from("markets")
        .select("*")
        .eq("resolver_user_id", resolverUserId)
        .order("close_time", { ascending: true });

    const normalizedMarkets = ((markets as Market[]) ?? []).map((market) =>
        withDerivedMarketStatus(market),
    );

    if (!normalizedMarkets.length) {
        return { markets: [], outcomes: [] };
    }

    const { data: outcomes } = await supabase
        .from("market_outcomes")
        .select("*")
        .in(
            "market_id",
            normalizedMarkets.map((market) => market.id),
        );

    return {
        markets: normalizedMarkets,
        outcomes: (outcomes as MarketOutcome[]) ?? [],
    };
}

export async function getPortfolio(userId: string): Promise<{
    balance: UserBalance | null;
    positions: Position[];
    trades: Trade[];
}> {
    const supabase = await createServerSupabaseClient();
    if (!supabase) {
        return {
            balance: mockBalances.find((b) => b.user_id === userId) ?? null,
            positions: mockPositions.filter((p) => p.user_id === userId),
            trades: mockTrades.filter((t) => t.user_id === userId),
        };
    }

    const [{ data: balance }, { data: positions }, { data: trades }] =
        await Promise.all([
            supabase
                .from("user_balances")
                .select("*")
                .eq("user_id", userId)
                .single(),
            supabase.from("positions").select("*").eq("user_id", userId),
            supabase
                .from("trades")
                .select("*")
                .eq("user_id", userId)
                .order("created_at", { ascending: false }),
        ]);

    return {
        balance: (balance as UserBalance) ?? null,
        positions: (positions as Position[]) ?? [],
        trades: (trades as Trade[]) ?? [],
    };
}

export async function getLeaderboard(): Promise<LeaderboardRow[]> {
    const supabase = await createServerSupabaseClient();
    if (!supabase) return mockLeaderboard;

    const { data: rpcData, error: rpcError } = await supabase.rpc(
        "get_leaderboard",
    );

    if (!rpcError && Array.isArray(rpcData) && rpcData.length > 0) {
        return rpcData as LeaderboardRow[];
    }

    const [{ data: users }, { data: positions }, { data: trades }] =
        await Promise.all([
            supabase.from("users").select("id, username, wallet_address"),
            supabase
                .from("positions")
                .select("user_id, realized_pnl, unrealized_pnl"),
            supabase.from("trades").select("user_id, market_id"),
        ]);

    const userRows =
        ((users as Array<{
            id: string;
            username: string;
            wallet_address: string;
        }>) ?? []);

    const pnlByUser = new Map<string, number>();
    for (const position of
        (positions as Array<{
            user_id: string;
            realized_pnl: number | string;
            unrealized_pnl: number | string;
        }>) ?? []) {
        const realized = Number(position.realized_pnl ?? 0);
        const unrealized = Number(position.unrealized_pnl ?? 0);
        pnlByUser.set(
            position.user_id,
            (pnlByUser.get(position.user_id) ?? 0) + realized + unrealized,
        );
    }

    const marketSetsByUser = new Map<string, Set<string>>();
    for (const trade of
        (trades as Array<{ user_id: string; market_id: string }>) ?? []) {
        if (!marketSetsByUser.has(trade.user_id)) {
            marketSetsByUser.set(trade.user_id, new Set());
        }
        marketSetsByUser.get(trade.user_id)?.add(trade.market_id);
    }

    const computedRows: LeaderboardRow[] = userRows.map((user) => ({
        user_id: user.id,
        username: user.username,
        wallet_address: user.wallet_address,
        total_returns: Number((pnlByUser.get(user.id) ?? 0).toFixed(2)),
        markets_participated: marketSetsByUser.get(user.id)?.size ?? 0,
    }));

    if (computedRows.length === 0) {
        return mockLeaderboard;
    }

    return computedRows.sort((a, b) => {
        if (b.total_returns !== a.total_returns) {
            return b.total_returns - a.total_returns;
        }
        return b.markets_participated - a.markets_participated;
    });
}

export async function getActivity(): Promise<ActivityEvent[]> {
    const supabase = await createServerSupabaseClient();
    if (!supabase) return mockActivity;

    const { data } = await supabase
        .from("activity_events")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);

    return (data as ActivityEvent[]) ?? mockActivity;
}

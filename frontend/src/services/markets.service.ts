import {
    ActivityEvent,
    AppUser,
    LeaderboardRow,
    Market,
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
import { createServerSupabaseClient } from "@/supabase/server";

type DashboardData = {
    markets: Market[];
    outcomes: MarketOutcome[];
};

export async function getUsers(): Promise<AppUser[]> {
    const supabase = await createServerSupabaseClient();
    if (!supabase) return mockUsers;

    const { data } = await supabase.from("users").select("*");
    return (data as AppUser[]) ?? mockUsers;
}

export async function getDashboardData(): Promise<DashboardData> {
    const supabase = await createServerSupabaseClient();
    if (!supabase) {
        return { markets: mockMarkets, outcomes: mockOutcomes };
    }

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

    return {
        markets: (markets as Market[]) ?? mockMarkets,
        outcomes: (outcomes as MarketOutcome[]) ?? mockOutcomes,
    };
}

export async function getMarketBySlug(slug: string): Promise<{
    market: Market | null;
    outcomes: MarketOutcome[];
    trades: Trade[];
}> {
    const supabase = await createServerSupabaseClient();
    if (!supabase) {
        const market = mockMarkets.find((m) => m.slug === slug) ?? null;
        return {
            market,
            outcomes: market
                ? mockOutcomes.filter((o) => o.market_id === market.id)
                : [],
            trades: market
                ? mockTrades.filter((t) => t.market_id === market.id)
                : [],
        };
    }

    const { data: market } = await supabase
        .from("markets")
        .select("*")
        .eq("slug", slug)
        .single();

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
        market: market as Market,
        outcomes: (outcomes as MarketOutcome[]) ?? [],
        trades: (trades as Trade[]) ?? [],
    };
}

export async function getMarketById(id: string): Promise<Market | null> {
    const supabase = await createServerSupabaseClient();
    if (!supabase) {
        return mockMarkets.find((market) => market.id === id) ?? null;
    }

    const { data } = await supabase
        .from("markets")
        .select("*")
        .eq("id", id)
        .single();
    return (data as Market) ?? null;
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

    const { data } = await supabase.rpc("get_leaderboard");
    return (data as LeaderboardRow[]) ?? mockLeaderboard;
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

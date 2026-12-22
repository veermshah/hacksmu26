import { MarketCard } from "@/components/market/market-card";
import { MarketTable } from "@/components/market/market-table";
import { EmptyState } from "@/components/ui/empty-state";
import { getDashboardData } from "@/services/markets.service";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export default async function MarketsPage({
    searchParams,
}: {
    searchParams: Promise<{ q?: string; status?: string; sort?: string }>;
}) {
    const query = await searchParams;
    const { markets, outcomes, isSample } = await getDashboardData();
    const q = (query.q ?? "").toLowerCase();
    const status = query.status ?? "all";
    const sort = query.sort ?? "close-time";

    const filtered = markets.filter((market) => {
        const queryMatch = !q || market.title.toLowerCase().includes(q);
        const statusMatch = status === "all" || market.status === status;
        return queryMatch && statusMatch;
    });

    const sorted = [...filtered].sort((a, b) => {
        if (sort === "volume") {
            const volumeA = outcomes
                .filter((outcome) => outcome.market_id === a.id)
                .reduce((sum, outcome) => sum + outcome.volume, 0);
            const volumeB = outcomes
                .filter((outcome) => outcome.market_id === b.id)
                .reduce((sum, outcome) => sum + outcome.volume, 0);
            return volumeB - volumeA;
        }

        return (
            new Date(a.close_time).getTime() - new Date(b.close_time).getTime()
        );
    });

    return (
        <div className="space-y-6">
            <form className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:flex-row">
                <Input
                    name="q"
                    defaultValue={q}
                    placeholder="Filter by market title"
                />
                <Select name="status" defaultValue={status}>
                    <option value="all">All statuses</option>
                    <option value="active">Active</option>
                    <option value="upcoming">Upcoming</option>
                    <option value="closed">Closed</option>
                    <option value="resolved">Resolved</option>
                </Select>
                <Select name="sort" defaultValue={sort}>
                    <option value="close-time">Sort by close time</option>
                    <option value="volume">Sort by volume</option>
                </Select>
                <button
                    type="submit"
                    className="rounded-xl bg-cyan-500 px-4 text-sm font-semibold text-slate-950"
                >
                    Apply
                </button>
            </form>

            {isSample ? (
                <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                    Sample markets. The live database is offline, so trading is
                    turned off.
                </p>
            ) : null}

            {sorted.length === 0 ? (
                <EmptyState
                    title="No markets match your filter"
                    description="Try a different query, status, or sort option."
                />
            ) : null}

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {sorted.map((market) => (
                    <MarketCard
                        key={market.id}
                        market={market}
                        outcomes={outcomes.filter(
                            (outcome) => outcome.market_id === market.id,
                        )}
                    />
                ))}
            </div>

            {sorted.length > 0 ? (
                <div>
                    <h2 className="mb-3 text-xl font-semibold">Table View</h2>
                    <MarketTable markets={sorted} outcomes={outcomes} />
                </div>
            ) : null}
        </div>
    );
}

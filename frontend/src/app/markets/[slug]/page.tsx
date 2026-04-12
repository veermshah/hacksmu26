import { notFound } from "next/navigation";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { TradeForm } from "@/components/market/trade-form";
import { PriceBadge } from "@/components/market/price-badge";
import { MarketActivityFeed } from "@/components/market/market-activity-feed";
import { ExplorerLink } from "@/components/ui/explorer-link";
import { getCurrentUser } from "@/services/auth.service";
import { getActivity, getMarketBySlug } from "@/services/markets.service";
import { formatDateTime } from "@/lib/format";
import { OnchainMarketPanel } from "@/components/market/onchain-market-panel";
import { impliedOddsFromState, toRoundedPercentages } from "@/lib/odds";

export default async function MarketDetailPage({
    params,
}: {
    params: Promise<{ slug: string }>;
}) {
    const { slug } = await params;
    const [user, marketData, activity] = await Promise.all([
        getCurrentUser(),
        getMarketBySlug(slug),
        getActivity(),
    ]);

    const { market, outcomes, trades } = marketData;

    if (!market) {
        notFound();
    }

    // Normalize displayed probabilities so they always sum to 100%.
    const normalizedPcts = toRoundedPercentages(impliedOddsFromState(outcomes));

    const relatedActivity = activity
        .filter((event) => event.market_id === market.id)
        .slice(0, 8);

    return (
        <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
            <div className="space-y-6">
                <Card>
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <CardTitle>{market.title}</CardTitle>
                            <CardDescription className="mt-2">
                                {market.description}
                            </CardDescription>
                        </div>
                        <ExplorerLink
                            type="account"
                            value={market.onchain_market_id}
                            label="On-chain Account"
                        />
                    </div>

                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                        <Meta
                            label="Close time"
                            value={formatDateTime(market.close_time)}
                        />
                        <Meta
                            label="Resolution source"
                            value={market.resolution_source}
                        />
                        <Meta
                            label="Market rules"
                            value={market.resolution_rules}
                        />
                        <Meta label="Current status" value={market.status} />
                    </div>

                    <div className="mt-5 grid gap-3 sm:grid-cols-2">
                        {outcomes.map((outcome, idx) => (
                            <div
                                key={outcome.id}
                                className="rounded-xl border border-slate-800 p-3"
                            >
                                <p className="text-sm font-medium">
                                    {outcome.label}
                                </p>
                                <div className="mt-2 flex items-center justify-between">
                                    <PriceBadge
                                        price={normalizedPcts[idx] / 100}
                                    />
                                    <span className="text-xs text-slate-400">
                                        Vol {outcome.volume.toFixed(0)}
                                    </span>
                                </div>
                            </div>
                        ))}
                    </div>
                    <p className="mt-2 text-xs text-slate-500">
                        Displayed odds are normalized from market state and always sum to 100%.
                    </p>
                </Card>

                <Card>
                    <CardTitle>Market Activity Chart (Placeholder)</CardTitle>
                    <div className="mt-4 h-48 rounded-xl border border-dashed border-slate-700 bg-slate-950/60" />
                </Card>

                <Card>
                    <CardTitle>Recent Trades</CardTitle>
                    <div className="mt-4 space-y-2 text-sm">
                        {trades.length === 0 ? (
                            <p className="text-slate-400">No trades yet.</p>
                        ) : null}
                        {trades.slice(0, 10).map((trade) => (
                            <div
                                key={trade.id}
                                className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2"
                            >
                                <div>
                                    <p>
                                        Qty {trade.quantity} @{" "}
                                        {trade.price.toFixed(2)} credits
                                    </p>
                                    <p className="text-xs text-slate-400">
                                        {formatDateTime(trade.created_at)}
                                    </p>
                                </div>
                                <ExplorerLink type="tx" value={trade.tx_signature} />
                            </div>
                        ))}
                    </div>
                </Card>

                <MarketActivityFeed events={relatedActivity} />
            </div>

            <div>
                <div className="space-y-6">
                    <TradeForm
                        userId={user.id}
                        marketId={market.id}
                        outcomes={outcomes}
                    />
                    <OnchainMarketPanel slug={slug} />
                </div>
            </div>
        </div>
    );
}

function Meta({ label, value }: { label: string; value: string }) {
    return (
        <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
            <p className="text-xs text-slate-400">{label}</p>
            <p className="mt-1 text-sm">{value}</p>
        </div>
    );
}

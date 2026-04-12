import { notFound } from "next/navigation";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { FairnessAttestation } from "@/components/admin/fairness-attestation";
import { ResolutionForm } from "@/components/admin/resolution-form";
import { StatusBadge } from "@/components/market/status-badge";
import { PriceBadge } from "@/components/market/price-badge";
import { ShareMarketCallCard } from "@/components/market/share-market-call-card";
import { ExplorerLink } from "@/components/ui/explorer-link";
import { getCurrentUser } from "@/services/auth.service";
import {
    getMarketBySlug,
    getMarketResolution,
    getUsers,
} from "@/services/markets.service";
import { formatDateTime } from "@/lib/format";
import { OnchainMarketPanel } from "@/components/market/onchain-market-panel";
import { impliedOddsFromState, toRoundedPercentages } from "@/lib/odds";

export default async function MarketDetailPage({
    params,
}: {
    params: Promise<{ slug: string }>;
}) {
    const { slug } = await params;
    const [user, marketData, users] = await Promise.all([
        getCurrentUser(),
        getMarketBySlug(slug),
        getUsers(),
    ]);

    const { market, outcomes, trades } = marketData;

    if (!market) {
        notFound();
    }

    const resolution = await getMarketResolution(market.id);
    const userMap = new Map(users.map((entry) => [entry.id, entry.username]));
    const creatorName = userMap.get(market.created_by) ?? "Unknown user";
    const resolverName = market.resolver_user_id
        ? userMap.get(market.resolver_user_id) ?? "Unknown user"
        : "Unassigned";
    const winningOutcome = resolution?.winning_outcome_id
        ? outcomes.find((outcome) => outcome.id === resolution.winning_outcome_id)
        : null;

    // Normalize displayed probabilities so they always sum to 100%.
    const normalizedPcts = toRoundedPercentages(impliedOddsFromState(outcomes));

    const topOdds = outcomes
        .slice(0, 2)
        .map((outcome, index) => `${outcome.label}: ${normalizedPcts[index]}%`)
        .join(" | ");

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
                        <StatusBadge status={market.status} />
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
                        <Meta label="Creator" value={creatorName} />
                        <Meta label="Assigned resolver" value={resolverName} />
                        <Meta
                            label="Creator attested"
                            value={market.creator_attestation_accepted ? "Yes" : "No"}
                        />
                        <Meta
                            label="Resolver attested"
                            value={market.resolver_attestation_accepted ? "Yes" : "No"}
                        />
                        {winningOutcome ? (
                            <Meta
                                label="Winning outcome"
                                value={winningOutcome.label}
                            />
                        ) : null}
                    </div>

                    {market.status === "pending_attestation" ? (
                        <div className="mt-4 rounded-xl border border-amber-500/20 bg-amber-500/10 p-3 text-sm text-amber-100">
                            This market is waiting on fairness attestations before it can go live.
                        </div>
                    ) : null}

                    {market.status === "closed" ? (
                        <div className="mt-4 rounded-xl border border-sky-500/20 bg-sky-500/10 p-3 text-sm text-sky-100">
                            Trading has ended. This market is awaiting explicit resolver submission.
                        </div>
                    ) : null}

                    {resolution ? (
                        <div className="mt-4 rounded-xl border border-violet-500/20 bg-violet-500/10 p-4 text-sm text-violet-100">
                            <p className="font-semibold">Resolution record</p>
                            <p className="mt-2">
                                Notes: {resolution.resolution_notes}
                            </p>
                            <p className="mt-1">
                                Source URL: {resolution.resolution_source_url || "Not provided"}
                            </p>
                        </div>
                    ) : null}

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

                <ShareMarketCallCard
                    market={{
                        marketId: market.id,
                        title: market.title,
                        description: market.description,
                        category: market.market_type,
                        endTime: market.close_time,
                        odds: topOdds || undefined,
                        url: `/markets/${slug}`,
                    }}
                />
            </div>

            <div>
                <div className="space-y-6">
                    {user.id === market.created_by &&
                    !market.creator_attestation_accepted ? (
                        <FairnessAttestation
                            marketId={market.id}
                            role="creator"
                            accepted={false}
                            helperText="You cannot resolve your own market. Once both parties attest, the market can go live."
                        />
                    ) : null}
                    {user.id === market.resolver_user_id &&
                    !market.resolver_attestation_accepted ? (
                        <FairnessAttestation
                            marketId={market.id}
                            role="resolver"
                            accepted={false}
                            helperText="As the assigned resolver, you also cannot trade on this market."
                        />
                    ) : null}
                    {user.id === market.resolver_user_id &&
                    market.status === "closed" ? (
                        <ResolutionForm marketId={market.id} outcomes={outcomes} />
                    ) : null}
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

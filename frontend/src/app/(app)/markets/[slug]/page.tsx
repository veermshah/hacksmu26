import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ExternalLink, Trophy } from "lucide-react";
import { getEvent } from "@/data/events";
import { getMarket } from "@/data/markets";
import { getPortfolio } from "@/data/portfolio";
import { Card, SectionHeading } from "@/components/ui/card";
import { Stat } from "@/components/ui/stat";
import { closeLabel, formatCredits } from "@/components/ui/format";
import { LocalTime } from "@/components/ui/local-time";
import { getViewer } from "@/components/session/server-viewer";
import { MarketStatusBadge } from "@/components/market/status-badge";
import { PriceChart } from "@/components/market/price-chart";
import { TradeProvider, type Holding } from "@/components/market/trade-context";
import { OutcomeList } from "@/components/market/outcome-list";
import { MobileTradeBar, TradeAside } from "@/components/market/trade-dock";
import { ClaimCard } from "@/components/market/claim-card";
import { RecentTrades } from "@/components/market/recent-trades";

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
    const { slug } = await params;
    const market = await getMarket(slug);
    if (!market) return { title: "Market" };
    const odds = market.outcomes.map((o) => `${o.label} ${Math.round(o.price * 100)}%`).join(" · ");
    return { title: market.question, description: odds };
}

function isUrl(value: string) {
    return /^https?:\/\//i.test(value.trim());
}

export default async function MarketPage({ params }: { params: Params }) {
    const { slug } = await params;
    const [market, viewer] = await Promise.all([getMarket(slug), getViewer()]);
    if (!market) notFound();

    const [event, portfolio] = await Promise.all([
        market.eventSlug ? getEvent(market.eventSlug) : Promise.resolve(null),
        viewer?.wallet ? getPortfolio(viewer.wallet) : Promise.resolve(null),
    ]);

    const positions = portfolio?.positions.filter((p) => p.marketSlug === slug) ?? [];
    const holdings: Holding[] = positions.map((p) => ({ outcome: p.outcome, shares: p.shares }));
    const claimable = positions.reduce((sum, p) => sum + p.claimable, 0);
    const winner = market.winningOutcome !== null ? market.outcomes[market.winningOutcome] : null;

    return (
        <TradeProvider market={market} holdings={holdings}>
            <div className="grid gap-8 pb-20 lg:grid-cols-[minmax(0,1fr)_380px] lg:pb-0">
                <div className="min-w-0 space-y-8">
                    <header className="space-y-3">
                        {event ? (
                            <Link
                                href={`/events/${event.slug}`}
                                className="inline-flex items-center gap-1 text-sm font-medium text-muted hover:text-fg"
                            >
                                <ChevronLeft className="size-4" aria-hidden />
                                {event.name}
                            </Link>
                        ) : null}
                        <div className="flex flex-wrap items-center gap-2">
                            <MarketStatusBadge status={market.status} closeTime={market.closeTime} winnerLabel={winner?.label} />
                            <span className="text-sm text-faint">{closeLabel(market.closeTime, market.status)}</span>
                        </div>
                        <h1 className="font-display text-2xl font-bold tracking-tight text-balance sm:text-4xl">{market.question}</h1>
                        <dl className="flex flex-wrap gap-x-8 gap-y-3 pt-1">
                            <Stat label="Volume" value={`${formatCredits(market.volume, { compact: true })}`} hint="credits traded" />
                            <Stat label="Traders" value={market.traders} />
                            <Stat label="Pool" value={formatCredits(market.pool, { compact: true })} hint="backs every payout" />
                        </dl>
                    </header>

                    {winner ? (
                        <div className="flex items-center gap-3 rounded-card border border-line bg-surface p-5">
                            <Trophy className="size-6 shrink-0 text-accent-ink" aria-hidden />
                            <p>
                                <span className="font-semibold">{winner.label}</span>{" "}
                                <span className="text-muted">won. Each {winner.label} share pays 1 credit.</span>
                            </p>
                        </div>
                    ) : null}

                    <ClaimCard market={market} claimable={claimable} />

                    <Card className="p-4 sm:p-5">
                        <PriceChart market={market} />
                    </Card>

                    <section aria-labelledby="outcomes-heading">
                        <SectionHeading id="outcomes-heading" title="Outcomes" />
                        <OutcomeList />
                        {holdings.length ? (
                            <p className="mt-3 text-sm text-muted">
                                You hold{" "}
                                {holdings
                                    .filter((h) => h.shares > 0)
                                    .map((h) => `${formatCredits(h.shares)} ${market.outcomes[h.outcome]?.label ?? ""}`)
                                    .join(", ")}
                                .{" "}
                                <Link href="/portfolio" className="font-medium text-accent-ink hover:underline">
                                    Portfolio
                                </Link>
                            </p>
                        ) : null}
                    </section>

                    <section aria-labelledby="rules-heading">
                        <SectionHeading id="rules-heading" title="Rules" />
                        <div className="space-y-4 rounded-card border border-line bg-surface p-5 text-sm">
                            <p className="whitespace-pre-line text-pretty">{market.rules || "No extra rules were given."}</p>
                            <dl className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
                                <div>
                                    <dt className="text-xs font-medium uppercase tracking-wide text-faint">Resolution source</dt>
                                    <dd className="mt-1">
                                        {isUrl(market.resolutionSource) ? (
                                            <a
                                                href={market.resolutionSource}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1 break-all font-medium text-accent-ink hover:underline"
                                            >
                                                {market.resolutionSource.replace(/^https?:\/\//, "")}
                                                <ExternalLink className="size-3.5 shrink-0" aria-hidden />
                                                <span className="sr-only">(opens in a new tab)</span>
                                            </a>
                                        ) : (
                                            market.resolutionSource || "Set by the organizer"
                                        )}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs font-medium uppercase tracking-wide text-faint">Trading closes</dt>
                                    <dd className="mt-1">
                                        <LocalTime iso={market.closeTime} />
                                    </dd>
                                </div>
                            </dl>
                            <p className="text-xs text-faint">
                                The organizer resolves this market from the source above. Each winning share pays exactly 1 credit,
                                and the result is recorded on Solana devnet.
                            </p>
                        </div>
                    </section>

                    <section aria-labelledby="trades-heading">
                        <SectionHeading id="trades-heading" title="Recent trades" />
                        <RecentTrades trades={market.recentTrades} outcomes={market.outcomes} />
                    </section>
                </div>

                <TradeAside />
            </div>
            <MobileTradeBar />
        </TradeProvider>
    );
}

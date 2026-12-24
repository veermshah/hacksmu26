import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getEvent } from "@/data/events";
import { getMarket, listMarkets } from "@/data/markets";
import { getLeaderboard } from "@/data/leaderboard";
import { CheckCircle2, Lock } from "lucide-react";
import { Badge, LiveDot } from "@/components/ui/badge";
import { Wordmark } from "@/components/ui/logo";
import { displayNameFor, formatCredits, formatShares, timeAgo } from "@/components/ui/format";
import { outcomeColor } from "@/components/ui/outcome-color";
import { OddsBar } from "@/components/market/odds-bar";
import { AutoRefresh } from "@/components/event/auto-refresh";
import { FullscreenButton } from "@/components/event/fullscreen-button";
import { liveBoardMarkets, liveBoardPhase, type LiveBoardPhase } from "@/lib/live-board";
import { cn } from "@/lib/utils";
import type { MarketDetail, MarketOutcome, MarketSummary, TradeRecord } from "@/types/app";

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
    const { slug } = await params;
    const event = await getEvent(slug);
    return { title: event ? `${event.name} live` : "Live", robots: { index: false } };
}

export default async function LiveBoardPage({ params }: { params: Params }) {
    const { slug } = await params;
    const event = await getEvent(slug);
    if (!event) notFound();

    const [markets, leaderboard, headerList] = await Promise.all([
        listMarkets({ eventSlug: slug }),
        getLeaderboard({ eventSlug: slug }),
        headers(),
    ]);
    // Open markets first, then closed ones awaiting a result, then resolved ones.
    const top = liveBoardMarkets(markets, { limit: 6 });
    const details = (await Promise.all(top.map((m) => getMarket(m.slug)))).filter((m): m is MarketDetail => m !== null);
    const byMarket = new Map(details.map((m) => [m.slug, m]));
    const trades: (TradeRecord & { market: MarketDetail })[] = details
        .flatMap((m) => m.recentTrades.map((t) => ({ ...t, market: m })))
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
        .slice(0, 7);

    const host = headerList.get("x-forwarded-host") ?? headerList.get("host") ?? "";
    const joinUrl = event.inviteCode ? `${host}/join/${event.inviteCode}` : null;

    return (
        <div className="flex min-h-dvh flex-col gap-[2vh] bg-bg p-[3vh] text-fg">
            <AutoRefresh intervalMs={5000} />

            <header className="flex items-center gap-6">
                <Wordmark className="text-[clamp(1.25rem,2vw,2rem)]" />
                <div className="h-8 w-px bg-line" aria-hidden />
                <h1 className="min-w-0 flex-1 truncate font-display text-[clamp(1.5rem,3vw,3rem)] font-bold tracking-tight">
                    {event.name}
                </h1>
                <span className="flex items-center gap-2 rounded-full bg-yes-soft px-4 py-1.5 text-[clamp(0.9rem,1.2vw,1.25rem)] font-semibold text-yes">
                    <LiveDot className="size-3" />
                    LIVE
                </span>
                <FullscreenButton />
            </header>

            <div className="grid flex-1 gap-[2vh] lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <main className="grid content-start gap-[2vh] xl:grid-cols-2">
                    {top.length === 0 ? (
                        <div className="col-span-full grid place-items-center rounded-card border border-line bg-surface p-12 text-center">
                            <p className="font-display text-[clamp(2rem,4vw,4rem)] font-bold">Markets open soon</p>
                            <p className="mt-2 text-[clamp(1rem,1.6vw,1.5rem)] text-muted">Join now to get your free credits.</p>
                        </div>
                    ) : (
                        top.map((summary) => (
                            <LiveMarketCard key={summary.slug} market={byMarket.get(summary.slug) ?? summary} phase={liveBoardPhase(summary)} />
                        ))
                    )}
                </main>

                <aside className="flex flex-col gap-[2vh]">
                    {joinUrl ? (
                        <div className="rounded-card bg-accent p-[2.5vh] text-accent-fg">
                            <p className="text-[clamp(1rem,1.4vw,1.5rem)] font-semibold">Play along. Free credits.</p>
                            <p className="mt-1 font-mono text-[clamp(1.1rem,1.8vw,2rem)] font-bold break-all">{joinUrl}</p>
                            <p className="mt-2 text-[clamp(0.9rem,1.2vw,1.25rem)]">
                                Code <span className="font-mono font-bold tracking-widest">{event.inviteCode}</span>
                            </p>
                        </div>
                    ) : null}

                    <section className="rounded-card border border-line bg-surface p-[2.5vh]" aria-label="Latest trades">
                        <h2 className="mb-[1.5vh] text-[clamp(1rem,1.4vw,1.5rem)] font-semibold text-muted">Latest trades</h2>
                        {trades.length === 0 ? (
                            <p className="text-[clamp(1rem,1.3vw,1.35rem)] text-faint">Waiting for the first trade…</p>
                        ) : (
                            <ul className="space-y-[1.2vh]" aria-live="polite">
                                {trades.map((t) => {
                                    const outcome = t.market.outcomes[t.outcome];
                                    return (
                                        <li
                                            key={`${t.signature}-${t.outcome}`}
                                            className="flex animate-rise items-baseline gap-2 text-[clamp(0.95rem,1.3vw,1.35rem)]"
                                        >
                                            <span className="truncate font-semibold">{displayNameFor(t)}</span>
                                            <span className="shrink-0 text-muted">{t.side === "buy" ? "bought" : "sold"}</span>
                                            <span className="tabular shrink-0">{formatShares(t.shares)}</span>
                                            <span className="shrink-0 font-semibold" style={{ color: outcomeColor(t.outcome, outcome?.label) }}>
                                                {outcome?.label}
                                            </span>
                                            <span className="ml-auto shrink-0 text-[0.8em] text-faint">{timeAgo(t.timestamp)}</span>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </section>

                    <section className="flex-1 rounded-card border border-line bg-surface p-[2.5vh]" aria-label="Top players">
                        <h2 className="mb-[1.5vh] text-[clamp(1rem,1.4vw,1.5rem)] font-semibold text-muted">Top players</h2>
                        {leaderboard.length === 0 ? (
                            <p className="text-[clamp(1rem,1.3vw,1.35rem)] text-faint">No rankings yet.</p>
                        ) : (
                            <ol className="space-y-[1vh]">
                                {leaderboard.slice(0, 5).map((row) => (
                                    <li key={row.wallet} className="flex items-baseline gap-3 text-[clamp(1rem,1.4vw,1.5rem)]">
                                        <span className="tabular w-8 font-display font-bold text-accent-ink">{row.rank}</span>
                                        <span className="min-w-0 flex-1 truncate font-medium">{displayNameFor(row)}</span>
                                        <span className="tabular font-semibold">{formatCredits(row.balance, { compact: true })}</span>
                                    </li>
                                ))}
                            </ol>
                        )}
                    </section>
                </aside>
            </div>
        </div>
    );
}

function LiveMarketCard({ market, phase }: { market: MarketSummary | MarketDetail; phase: LiveBoardPhase }) {
    const winningOutcome = "winningOutcome" in market ? market.winningOutcome : null;
    const winner: MarketOutcome | undefined =
        phase === "resolved" && winningOutcome !== null ? market.outcomes.find((o) => o.index === winningOutcome) : undefined;
    const sorted = [...market.outcomes].sort((a, b) => b.price - a.price);
    // A resolved market always shows its winner, even if it was a long shot.
    const outcomes = (winner ? [winner, ...sorted.filter((o) => o.index !== winner.index)] : sorted).slice(0, 4);
    const statusText = "text-[clamp(0.9rem,1.2vw,1.25rem)]";
    return (
        <section
            className={cn(
                "flex flex-col rounded-card border bg-surface p-[2.5vh]",
                phase === "resolved" ? "border-accent-ink/40" : "border-line",
            )}
            aria-label={market.question}
        >
            <div className="mb-[1.2vh]">
                {phase === "open" ? (
                    <Badge tone="yes" className={statusText}>
                        <LiveDot />
                        Trading
                    </Badge>
                ) : phase === "awaiting" ? (
                    <Badge tone="warn" className={statusText}>
                        <Lock className="size-[1em]" aria-hidden />
                        Trading closed · awaiting result
                    </Badge>
                ) : (
                    <Badge tone="accent" className={statusText}>
                        <CheckCircle2 className="size-[1em]" aria-hidden />
                        {winner ? `Result: ${winner.label}` : "Resolved"}
                    </Badge>
                )}
            </div>
            <h2 className="mb-[2vh] font-display text-[clamp(1.25rem,2.2vw,2.25rem)] leading-tight font-bold text-balance">
                {market.question}
            </h2>
            <div className="mt-auto space-y-[1.2vh]">
                {outcomes.map((o) => (
                    <OddsBar
                        key={o.index}
                        outcome={o}
                        size="xl"
                        winner={winner?.index === o.index}
                        className={cn(phase !== "open" && winner?.index !== o.index && "opacity-60")}
                    />
                ))}
            </div>
            <p className="tabular mt-[1.5vh] text-[clamp(0.85rem,1.1vw,1.1rem)] text-faint">
                {phase === "open" ? null : phase === "awaiting" ? "Final odds · " : "Closing odds · "}
                {formatCredits(market.volume, { compact: true })} credits traded · {market.traders} traders
            </p>
        </section>
    );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Gavel, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { closeLabel, formatCredits, formatPercent, isPastClose, isTradingOpen } from "@/components/ui/format";
import { outcomeColor } from "@/components/ui/outcome-color";
import { MarketStatusBadge } from "@/components/market/status-badge";
import { errorMessage } from "@/components/market/use-trade-adapter";
import { cn } from "@/lib/utils";
import type { MarketSummary } from "@/types/app";
import { useOrganizerAdapter } from "./use-organizer-adapter";

type Action = { kind: "close" | "resolve"; market: MarketSummary } | null;

export function MarketAdminList({ markets }: { markets: MarketSummary[] }) {
    const organizer = useOrganizerAdapter();
    const router = useRouter();
    const { toast } = useToast();
    const [action, setAction] = useState<Action>(null);
    const [winner, setWinner] = useState<number | null>(null);
    const [busy, setBusy] = useState(false);

    const needsResult = markets.filter((m) => m.status === "closed" || (m.status === "open" && isPastClose(m.closeTime)));
    const open = markets.filter((m) => isTradingOpen(m));
    const resolved = markets.filter((m) => m.status === "resolved");

    function start(kind: "close" | "resolve", market: MarketSummary) {
        setWinner(null);
        setAction({ kind, market });
    }

    async function confirm() {
        if (!action) return;
        setBusy(true);
        try {
            if (action.kind === "close") {
                await organizer.closeMarket(action.market.slug);
                toast({ tone: "success", title: "Trading closed", description: "Post the result when you know it." });
            } else {
                if (winner === null) return;
                if (action.market.status === "open") await organizer.closeMarket(action.market.slug);
                await organizer.resolveMarket(action.market.slug, winner);
                toast({
                    tone: "success",
                    title: `Resolved: ${action.market.outcomes[winner]?.label}`,
                    description: "Winners can claim their credits now.",
                });
            }
            setAction(null);
            router.refresh();
        } catch (error) {
            toast({ tone: "error", title: "That didn’t work", description: errorMessage(error) ?? undefined });
        } finally {
            setBusy(false);
        }
    }

    if (markets.length === 0) {
        return <EmptyState icon={Gavel} title="No markets yet" description="Create your first market for this event." />;
    }

    const row = (market: MarketSummary) => {
        const awaiting = market.status === "closed" || (market.status === "open" && isPastClose(market.closeTime));
        return (
            <li key={market.slug} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                        <MarketStatusBadge status={market.status} closeTime={market.closeTime} />
                        <span className="text-xs text-faint" suppressHydrationWarning>
                            {closeLabel(market.closeTime, market.status)}
                        </span>
                        {market.status === "resolved" && market.winningOutcome != null ? (
                            <span className="text-xs font-medium text-fg">
                                Resolved: {market.outcomes[market.winningOutcome]?.label ?? `Outcome ${market.winningOutcome + 1}`}
                            </span>
                        ) : null}
                    </div>
                    <Link href={`/markets/${market.slug}`} className="font-medium hover:underline">
                        {market.question}
                    </Link>
                    <p className="mt-0.5 text-xs text-muted">
                        {market.outcomes.map((o) => `${o.label} ${formatPercent(o.price)}`).join(" · ")} ·{" "}
                        {formatCredits(market.volume, { compact: true })} cr volume
                    </p>
                </div>
                {market.status !== "resolved" ? (
                    <div className="flex gap-2">
                        {!awaiting ? (
                            <Button variant="secondary" size="sm" onClick={() => start("close", market)}>
                                <Lock aria-hidden />
                                Close early
                            </Button>
                        ) : null}
                        <Button size="sm" variant={awaiting ? "primary" : "outline"} onClick={() => start("resolve", market)}>
                            <Gavel aria-hidden />
                            Resolve
                        </Button>
                    </div>
                ) : null}
            </li>
        );
    };

    return (
        <div className="space-y-8">
            {needsResult.length ? (
                <section aria-labelledby="needs-result">
                    <h3 id="needs-result" className="mb-2 text-sm font-semibold text-warn">
                        Needs a result ({needsResult.length})
                    </h3>
                    <ul className="space-y-2">{needsResult.map(row)}</ul>
                </section>
            ) : null}
            {open.length ? (
                <section aria-labelledby="open-markets">
                    <h3 id="open-markets" className="mb-2 text-sm font-semibold text-muted">
                        Open ({open.length})
                    </h3>
                    <ul className="space-y-2">{open.map(row)}</ul>
                </section>
            ) : null}
            {resolved.length ? (
                <section aria-labelledby="resolved-markets">
                    <h3 id="resolved-markets" className="mb-2 text-sm font-semibold text-muted">
                        Resolved ({resolved.length})
                    </h3>
                    <ul className="space-y-2">{resolved.map(row)}</ul>
                </section>
            ) : null}

            <Sheet
                open={action !== null}
                onClose={() => setAction(null)}
                title={action?.kind === "close" ? "Close trading early?" : "Post the result"}
            >
                {action ? (
                    <div className="space-y-4">
                        <p className="font-medium">{action.market.question}</p>
                        {action.kind === "close" ? (
                            <p className="text-sm text-muted">
                                Players won’t be able to buy or sell. You can post the result afterwards. This can’t be undone.
                            </p>
                        ) : (
                            <>
                                <fieldset>
                                    <legend className="mb-2 text-sm text-muted">Which outcome happened?</legend>
                                    <div className="space-y-2">
                                        {action.market.outcomes.map((o) => (
                                            <label
                                                key={o.index}
                                                className={cn(
                                                    "flex cursor-pointer items-center gap-3 rounded-xl border p-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--ring)]",
                                                    winner === o.index ? "border-accent-ink bg-accent-soft" : "border-line hover:border-line-strong",
                                                )}
                                            >
                                                <input
                                                    type="radio"
                                                    name="winner"
                                                    checked={winner === o.index}
                                                    onChange={() => setWinner(o.index)}
                                                    className="sr-only"
                                                />
                                                <span aria-hidden className="size-3 rounded-full" style={{ background: outcomeColor(o.index, o.label) }} />
                                                <span className="flex-1 font-medium">{o.label}</span>
                                                <span className="tabular text-sm text-muted">{formatPercent(o.price)}</span>
                                            </label>
                                        ))}
                                    </div>
                                </fieldset>
                                <p className="rounded-xl bg-warn-soft p-3 text-sm text-warn">
                                    Results are final and recorded on Solana. Check the resolution source before you confirm.
                                </p>
                            </>
                        )}
                        <div className="flex gap-2">
                            <Button variant="secondary" block onClick={() => setAction(null)}>
                                Cancel
                            </Button>
                            <Button
                                block
                                variant={action.kind === "close" ? "danger" : "primary"}
                                loading={busy}
                                disabled={action.kind === "resolve" && winner === null}
                                onClick={confirm}
                            >
                                {action.kind === "close"
                                    ? "Close trading"
                                    : winner === null
                                      ? "Pick the winner"
                                      : `Resolve as ${action.market.outcomes[winner]?.label}`}
                            </Button>
                        </div>
                    </div>
                ) : null}
            </Sheet>
        </div>
    );
}

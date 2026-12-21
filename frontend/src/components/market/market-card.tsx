import Link from "next/link";
import { BarChart3, Clock, Users } from "lucide-react";
import { closeLabel, formatCredits } from "@/components/ui/format";
import type { MarketSummary } from "@/types/app";
import { MarketStatusBadge } from "./status-badge";
import { OddsBar } from "./odds-bar";

export function MarketCard({ market }: { market: MarketSummary }) {
    const sorted = [...market.outcomes].sort((a, b) => b.price - a.price);
    const shown = sorted.slice(0, 3);
    const hidden = market.outcomes.length - shown.length;

    return (
        <article className="group relative flex flex-col rounded-card border border-line bg-surface p-5 shadow-card transition-colors hover:border-line-strong has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-[var(--ring)]">
            <div className="mb-3 flex items-center justify-between gap-2">
                <MarketStatusBadge status={market.status} closeTime={market.closeTime} />
                <span className="flex items-center gap-1 text-xs text-faint">
                    <Clock className="size-3.5" aria-hidden />
                    {closeLabel(market.closeTime, market.status)}
                </span>
            </div>
            <h3 className="mb-4 text-base font-semibold leading-snug text-balance">
                <Link
                    href={`/markets/${market.slug}`}
                    className="after:absolute after:inset-0 after:rounded-card focus-visible:outline-none"
                >
                    {market.question}
                </Link>
            </h3>
            <div className="mt-auto space-y-1.5">
                {shown.map((outcome) => (
                    <OddsBar key={outcome.index} outcome={outcome} />
                ))}
                {hidden > 0 ? <p className="pt-1 text-xs text-faint">+{hidden} more outcomes</p> : null}
            </div>
            <dl className="mt-4 flex items-center gap-4 text-xs text-muted">
                <div className="flex items-center gap-1">
                    <dt>
                        <BarChart3 className="size-3.5" aria-hidden />
                        <span className="sr-only">Volume</span>
                    </dt>
                    <dd className="tabular">{formatCredits(market.volume, { compact: true })} cr</dd>
                </div>
                <div className="flex items-center gap-1">
                    <dt>
                        <Users className="size-3.5" aria-hidden />
                        <span className="sr-only">Traders</span>
                    </dt>
                    <dd className="tabular">{market.traders}</dd>
                </div>
            </dl>
        </article>
    );
}

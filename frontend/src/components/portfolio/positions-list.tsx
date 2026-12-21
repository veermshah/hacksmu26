import Link from "next/link";
import { BriefcaseBusiness } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { formatCredits, formatShares, formatSignedCredits } from "@/components/ui/format";
import { outcomeColor } from "@/components/ui/outcome-color";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { PortfolioPosition } from "@/types/app";

export function PositionsList({ positions }: { positions: PortfolioPosition[] }) {
    if (positions.length === 0) {
        return (
            <EmptyState
                icon={BriefcaseBusiness}
                title="No open positions"
                description="Pick a market and make your first call. Your positions show up here."
                action={
                    <Link href="/events" className={buttonVariants()}>
                        Find a market
                    </Link>
                }
            />
        );
    }

    return (
        <ul className="space-y-2" aria-label="Open positions">
            {positions.map((p) => {
                const pnl = p.currentValue - p.costBasis;
                return (
                    <li key={`${p.marketSlug}-${p.outcome}`}>
                        <Link
                            href={`/markets/${p.marketSlug}`}
                            className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-line-strong"
                        >
                            <span
                                aria-hidden
                                className="h-10 w-1.5 shrink-0 rounded-full"
                                style={{ background: outcomeColor(p.outcome, p.outcomeLabel) }}
                            />
                            <div className="min-w-0 flex-1">
                                <p className="truncate font-medium">{p.question}</p>
                                <p className="mt-0.5 text-sm text-muted">
                                    <span className="tabular">{formatShares(p.shares)}</span> {p.outcomeLabel} ·{" "}
                                    <span className="tabular">cost {formatCredits(p.costBasis)}</span>
                                    {p.status !== "open" ? (
                                        <Badge className="ml-2" tone={p.status === "resolved" ? "accent" : "warn"}>
                                            {p.status === "resolved" ? "Resolved" : "Awaiting result"}
                                        </Badge>
                                    ) : null}
                                </p>
                            </div>
                            <div className="text-right">
                                <p className="tabular font-semibold">{formatCredits(p.currentValue)}</p>
                                <p className={cn("tabular text-xs", pnl >= 0 ? "text-yes" : "text-no")}>{formatSignedCredits(pnl)}</p>
                            </div>
                        </Link>
                    </li>
                );
            })}
        </ul>
    );
}

import Link from "next/link";
import { formatCredits, formatShares, formatSignedCredits } from "@/components/ui/format";
import { outcomeColor } from "@/components/ui/outcome-color";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { PortfolioPosition } from "@/types/app";

/** Resolved positions that are done: claimed winners and outcomes that lost. */
export function SettledList({ positions }: { positions: PortfolioPosition[] }) {
    if (positions.length === 0) return null;
    return (
        <section aria-labelledby="settled-heading" className="mt-8">
            <h2 id="settled-heading" className="mb-3 font-semibold">
                Settled <span className="tabular text-muted">({positions.length})</span>
            </h2>
            <ul className="space-y-2">
                {positions.map((p) => {
                    const payout = p.won ? p.shares : 0;
                    const pnl = payout - p.costBasis;
                    return (
                        <li key={`${p.marketSlug}-${p.outcome}`}>
                            <Link
                                href={`/markets/${p.marketSlug}`}
                                className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-line-strong"
                            >
                                <span
                                    aria-hidden
                                    className="h-10 w-1.5 shrink-0 rounded-full opacity-60"
                                    style={{ background: outcomeColor(p.outcome, p.outcomeLabel) }}
                                />
                                <div className="min-w-0 flex-1">
                                    <p className="truncate font-medium">{p.question}</p>
                                    <p className="mt-0.5 text-sm text-muted">
                                        <span className="tabular">{formatShares(p.shares)}</span> {p.outcomeLabel} ·{" "}
                                        <span className="tabular">cost {formatCredits(p.costBasis)}</span>
                                        <Badge className="ml-2" tone={p.won ? "yes" : "neutral"}>
                                            {p.won ? (p.claimed ? "Won · claimed" : "Won") : "Lost"}
                                        </Badge>
                                    </p>
                                </div>
                                <div className="text-right">
                                    <p className="tabular font-semibold">
                                        {p.won ? `+${formatCredits(payout)}` : formatCredits(0)}
                                        <span className="sr-only"> credits paid out</span>
                                    </p>
                                    <p className={cn("tabular text-xs", pnl >= 0 ? "text-yes" : "text-no")}>{formatSignedCredits(pnl)}</p>
                                </div>
                            </Link>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}

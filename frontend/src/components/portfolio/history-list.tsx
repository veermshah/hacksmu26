import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, BadgeCheck, History } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { formatCredits, formatShares } from "@/components/ui/format";
import { LocalTime } from "@/components/ui/local-time";
import type { PortfolioHistoryItem } from "@/types/app";

export function HistoryList({ history }: { history: PortfolioHistoryItem[] }) {
    if (history.length === 0) {
        return <EmptyState icon={History} title="No trades yet" description="Every buy, sell and claim you make is listed here." />;
    }
    const sorted = [...history].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    return (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
            {sorted.map((item) => {
                const Icon = item.side === "buy" ? ArrowUpRight : item.side === "sell" ? ArrowDownRight : BadgeCheck;
                const iconClass = item.side === "buy" ? "text-yes" : item.side === "sell" ? "text-no" : "text-accent-ink";
                return (
                    <li key={`${item.signature}-${item.side}-${item.outcome}`} className="flex items-center gap-3 px-4 py-3 text-sm">
                        <Icon className={`size-4 shrink-0 ${iconClass}`} aria-hidden />
                        <div className="min-w-0 flex-1">
                            <Link href={`/markets/${item.marketSlug}`} className="block truncate font-medium hover:underline">
                                {item.question}
                            </Link>
                            <p className="text-muted">
                                {item.side === "claim" ? (
                                    <>
                                        Claimed winnings · {item.outcomeLabel} won
                                    </>
                                ) : (
                                    <>
                                        {item.side === "buy" ? "Bought" : "Sold"} <span className="tabular">{formatShares(item.shares)}</span>{" "}
                                        {item.outcomeLabel}
                                    </>
                                )}{" "}
                                · <LocalTime iso={item.timestamp} />
                            </p>
                        </div>
                        <span className={`tabular shrink-0 font-medium${item.side === "claim" ? " text-yes" : ""}`}>
                            {item.side === "buy" ? "−" : "+"}
                            {formatCredits(item.amount)}
                        </span>
                    </li>
                );
            })}
        </ul>
    );
}

import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { displayNameFor, formatCredits, formatShares, timeAgo } from "@/components/ui/format";
import { outcomeColor } from "@/components/ui/outcome-color";
import type { MarketOutcome, TradeRecord } from "@/types/app";

export function RecentTrades({ trades, outcomes }: { trades: TradeRecord[]; outcomes: MarketOutcome[] }) {
    if (trades.length === 0) {
        return <EmptyState title="No trades yet" description="Be the first to call it." />;
    }
    const sorted = [...trades].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()).slice(0, 20);
    return (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
            {sorted.map((trade) => {
                const outcome = outcomes[trade.outcome];
                const Icon = trade.side === "buy" ? ArrowUpRight : ArrowDownRight;
                return (
                    <li key={`${trade.signature}-${trade.outcome}`} className="flex items-center gap-3 px-4 py-3 text-sm">
                        <Icon className={trade.side === "buy" ? "size-4 text-yes" : "size-4 text-no"} aria-hidden />
                        <p className="min-w-0 flex-1 truncate">
                            <span className="font-medium">{displayNameFor(trade)}</span>{" "}
                            <span className="text-muted">{trade.side === "buy" ? "bought" : "sold"}</span>{" "}
                            <span className="tabular">{formatShares(trade.shares)}</span>{" "}
                            <span className="font-medium" style={{ color: outcomeColor(trade.outcome, outcome?.label) }}>
                                {outcome?.label ?? `#${trade.outcome}`}
                            </span>
                        </p>
                        <span className="tabular text-muted">{formatCredits(trade.amount)} cr</span>
                        <time dateTime={trade.timestamp} className="hidden w-20 text-right text-xs text-faint sm:block">
                            {timeAgo(trade.timestamp)}
                        </time>
                    </li>
                );
            })}
        </ul>
    );
}

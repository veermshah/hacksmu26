"use client";

import { formatPercent, formatPrice, isTradingOpen } from "@/components/ui/format";
import { outcomeColor } from "@/components/ui/outcome-color";
import { cn } from "@/lib/utils";
import { useTradeState } from "./trade-context";

/** Outcome rows with odds bars; tapping one opens the trade panel/sheet for it. */
export function OutcomeList() {
    const { market, select, outcome: selected } = useTradeState();
    const tradable = isTradingOpen(market);
    const rows = [...market.outcomes].sort((a, b) => b.price - a.price);

    return (
        <ul className="space-y-2" aria-label="Outcomes">
            {rows.map((outcome) => {
                const color = outcomeColor(outcome.index, outcome.label);
                const isWinner = market.winningOutcome === outcome.index;
                return (
                    <li
                        key={outcome.index}
                        className={cn(
                            "relative overflow-hidden rounded-2xl border bg-surface",
                            selected === outcome.index && tradable ? "border-line-strong" : "border-line",
                            isWinner && "border-accent-ink",
                        )}
                    >
                        <div
                            aria-hidden
                            className="absolute inset-y-0 left-0 opacity-15 transition-[width] duration-500"
                            style={{ width: `${outcome.price * 100}%`, background: color }}
                        />
                        <div className="relative flex items-center gap-3 p-3 pl-4">
                            <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: color }} />
                            <div className="min-w-0 flex-1">
                                <p className="truncate font-semibold">{outcome.label}</p>
                                <p className="text-xs text-muted">
                                    {isWinner ? "Winning outcome" : `${formatPrice(outcome.price)} credits per share`}
                                </p>
                            </div>
                            <span className="tabular font-display text-2xl font-bold">{formatPercent(outcome.price)}</span>
                            {tradable ? (
                                <button
                                    type="button"
                                    onClick={() => select(outcome.index, "buy")}
                                    className="h-10 rounded-xl px-4 text-sm font-semibold text-bg transition-[filter] hover:brightness-110"
                                    style={{ background: color }}
                                    aria-label={`Buy ${outcome.label} at ${formatPercent(outcome.price)}`}
                                >
                                    Buy
                                </button>
                            ) : null}
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}

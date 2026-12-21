import { cn } from "@/lib/utils";
import { formatPercent } from "@/components/ui/format";
import { outcomeColor } from "@/components/ui/outcome-color";
import type { MarketOutcome } from "@/types/app";

/** One outcome row: label, percentage and a proportional bar. */
export function OddsBar({
    outcome,
    winner,
    size = "md",
    className,
}: {
    outcome: MarketOutcome;
    winner?: boolean;
    size?: "md" | "lg" | "xl";
    className?: string;
}) {
    const color = outcomeColor(outcome.index, outcome.label);
    const pct = Math.max(0, Math.min(1, outcome.price)) * 100;
    return (
        <div className={cn("relative overflow-hidden rounded-xl bg-surface-2", className)}>
            <div
                aria-hidden
                className="absolute inset-y-0 left-0 rounded-xl opacity-25 transition-[width] duration-500"
                style={{ width: `${pct}%`, background: color }}
            />
            <div
                className={cn(
                    "relative flex items-center justify-between gap-3",
                    size === "md" && "h-10 px-3 text-sm",
                    size === "lg" && "h-14 px-4 text-lg",
                    size === "xl" && "h-[clamp(4rem,8vh,6rem)] px-6 text-[clamp(1.5rem,3vw,3rem)]",
                )}
            >
                <span className="flex min-w-0 items-center gap-2 font-medium">
                    <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: color }} />
                    <span className="truncate">{outcome.label}</span>
                    {winner ? <span className="text-xs font-semibold text-accent-ink">Winner</span> : null}
                </span>
                <span className="tabular font-display font-bold">{formatPercent(outcome.price)}</span>
            </div>
        </div>
    );
}

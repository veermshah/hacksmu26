import { MarketOutcome } from "@/types/domain";
import { PriceBadge } from "@/components/market/price-badge";
import { cn } from "@/lib/utils";

interface OutcomeSelectorProps {
    outcomes: MarketOutcome[];
    selectedOutcomeId: string;
    onSelect: (id: string) => void;
}

export function OutcomeSelector({
    outcomes,
    selectedOutcomeId,
    onSelect,
}: OutcomeSelectorProps) {
    return (
        <div className="grid gap-2 sm:grid-cols-2">
            {outcomes.map((outcome) => (
                <button
                    type="button"
                    key={outcome.id}
                    onClick={() => onSelect(outcome.id)}
                    className={cn(
                        "flex items-center justify-between rounded-xl border px-3 py-2 text-left transition",
                        selectedOutcomeId === outcome.id
                            ? "border-cyan-500 bg-cyan-500/10"
                            : "border-slate-700 bg-slate-900/70 hover:border-slate-500",
                    )}
                >
                    <div>
                        <p className="text-sm font-medium">{outcome.label}</p>
                        <p className="text-xs text-slate-400">
                            Vol {outcome.volume.toFixed(0)}
                        </p>
                    </div>
                    <PriceBadge price={outcome.current_price} />
                </button>
            ))}
        </div>
    );
}

import { Position, UserBalance } from "@/types/domain";
import { Card, CardTitle } from "@/components/ui/card";
import { formatCredits } from "@/lib/format";

export function PortfolioSummary({
    balance,
    positions,
}: {
    balance: UserBalance | null;
    positions: Position[];
}) {
    const unrealized = positions.reduce(
        (sum, position) => sum + position.unrealized_pnl,
        0,
    );
    const realized = positions.reduce(
        (sum, position) => sum + position.realized_pnl,
        0,
    );

    return (
        <Card>
            <CardTitle>Portfolio Summary</CardTitle>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <Metric
                    label="Credits Balance"
                    value={`${formatCredits(balance?.balance ?? 0)}`}
                />
                <Metric label="Open Positions" value={`${positions.length}`} />
                <Metric
                    label="PnL (R + U)"
                    value={formatCredits(realized + unrealized)}
                />
            </div>
        </Card>
    );
}

function Metric({ label, value }: { label: string; value: string }) {
    return (
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <p className="text-xs text-slate-400">{label}</p>
            <p className="text-lg font-semibold">{value}</p>
        </div>
    );
}

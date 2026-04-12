import Link from "next/link";
import { Market, MarketOutcome } from "@/types/domain";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/market/status-badge";
import { formatDateTime } from "@/lib/format";

export function MarketCard({
    market,
    outcomes,
}: {
    market: Market;
    outcomes: MarketOutcome[];
}) {
    const volume = outcomes.reduce((sum, outcome) => sum + outcome.volume, 0);

    return (
        <Link href={`/markets/${market.slug}`}>
            <Card className="h-full hover:border-cyan-500/60">
                <div className="mb-3 flex items-center justify-between">
                    <StatusBadge status={market.status} />
                    <p className="text-xs text-slate-400">
                        {market.market_type}
                    </p>
                </div>
                <CardTitle>{market.title}</CardTitle>
                <CardDescription className="mt-2 line-clamp-2">
                    {market.description}
                </CardDescription>
                <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
                    <span>Closes: {formatDateTime(market.close_time)}</span>
                    <span>Volume: {volume.toFixed(0)}</span>
                </div>
            </Card>
        </Link>
    );
}

import { PortfolioSummary } from "@/components/portfolio/portfolio-summary";
import { ProgramTransactionsCard } from "@/components/portfolio/program-transactions-card";
import { Card, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatCredits } from "@/lib/format";
import { getCurrentUser } from "@/services/auth.service";
import {
    getPortfolio,
    getProgramTransactionsPage,
} from "@/services/markets.service";

export default async function PortfolioPage() {
    const user = await getCurrentUser();
    const [{ balance, positions }, txPage] = await Promise.all([
        getPortfolio(user.id),
        getProgramTransactionsPage(undefined, 25),
    ]);

    return (
        <div className="space-y-6">
            <PortfolioSummary balance={balance} positions={positions} />

            <Card>
                <CardTitle>Open Positions</CardTitle>
                <div className="mt-4 space-y-2">
                    {positions.length === 0 ? (
                        <EmptyState
                            title="No positions yet"
                            description="Place your first trade in a market to start building your portfolio."
                        />
                    ) : null}
                    {positions.map((position) => (
                        <div
                            key={position.id}
                            className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2"
                        >
                            <p className="text-sm">
                                Quantity: {position.quantity.toFixed(2)}
                            </p>
                            <p className="text-xs text-slate-400">
                                Avg cost: {position.avg_cost.toFixed(3)} |
                                Unrealized P/L:{" "}
                                {formatCredits(position.unrealized_pnl)}
                            </p>
                        </div>
                    ))}
                </div>
            </Card>

            <ProgramTransactionsCard
                initialTransactions={txPage.transactions}
                initialCursor={txPage.nextCursor}
            />
        </div>
    );
}

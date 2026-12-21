import type { Metadata } from "next";
import { WalletCards } from "lucide-react";
import { getMarket } from "@/data/markets";
import { getPortfolio, splitPositions } from "@/data/portfolio";
import { PageHeader } from "@/components/ui/page-header";
import { FilterTabs } from "@/components/ui/filter-tabs";
import { Stat } from "@/components/ui/stat";
import { formatCredits, formatSignedCredits } from "@/components/ui/format";
import { getViewer } from "@/components/session/server-viewer";
import { SignInPrompt } from "@/components/portfolio/sign-in-prompt";
import { PositionsList } from "@/components/portfolio/positions-list";
import { HistoryList } from "@/components/portfolio/history-list";
import { Claimables } from "@/components/portfolio/claimables";
import { SettledList } from "@/components/portfolio/settled-list";
import type { MarketDetail } from "@/types/app";

export const metadata: Metadata = { title: "Portfolio" };

type Search = Promise<{ [key: string]: string | string[] | undefined }>;

export default async function PortfolioPage({ searchParams }: { searchParams: Search }) {
    const viewer = await getViewer();
    if (!viewer?.wallet) {
        return (
            <div>
                <PageHeader title="Portfolio" />
                <SignInPrompt
                    icon={WalletCards}
                    title="Sign in to see your portfolio"
                    description="Your balance, open positions and winnings live here."
                    next="/portfolio"
                />
            </div>
        );
    }

    const view = (await searchParams).view === "history" ? "history" : "positions";
    const portfolio = await getPortfolio(viewer.wallet);

    const claimablePositions = portfolio.positions.filter((p) => p.claimable > 0);
    const claimMarkets = await Promise.all(claimablePositions.map((p) => getMarket(p.marketSlug)));
    const claimItems = claimablePositions
        .map((position, i) => ({ position, market: claimMarkets[i] }))
        .filter((item): item is { position: typeof item.position; market: MarketDetail } => item.market !== null);

    // Claimed and losing positions move to "Settled" instead of disappearing.
    const { active, settled } = splitPositions(portfolio.positions);
    const positionsValue = active.reduce((sum, p) => sum + p.currentValue, 0);
    const unrealized = active.reduce((sum, p) => sum + (p.currentValue - p.costBasis), 0);

    return (
        <div className="space-y-8">
            <PageHeader title="Portfolio" />

            <dl className="grid grid-cols-2 gap-4 rounded-card border border-line bg-surface p-5 sm:grid-cols-4">
                <Stat label="Balance" value={formatCredits(portfolio.balance)} hint="credits to trade" />
                <Stat label="In positions" value={formatCredits(positionsValue)} hint="at current odds" />
                <Stat
                    label="Unrealized"
                    value={formatSignedCredits(unrealized)}
                    tone={unrealized > 0 ? "yes" : unrealized < 0 ? "no" : undefined}
                />
                <Stat label="Total" value={formatCredits(portfolio.balance + positionsValue)} />
            </dl>

            <Claimables items={claimItems} />

            <div>
                <FilterTabs
                    label="Portfolio sections"
                    className="mb-4"
                    tabs={[
                        { label: "Positions", href: "/portfolio", active: view === "positions", count: active.length },
                        { label: "History", href: "/portfolio?view=history", active: view === "history", count: portfolio.history.length },
                    ]}
                />
                {view === "positions" ? (
                    <>
                        <PositionsList positions={active} />
                        <SettledList positions={settled} />
                    </>
                ) : (
                    <HistoryList history={portfolio.history} />
                )}
            </div>
        </div>
    );
}

"use client";

import { useMemo } from "react";
import { Position, UserBalance } from "@/types/domain";
import { Card, CardTitle } from "@/components/ui/card";
import { formatCredits } from "@/lib/format";
import { useHackOddsIdl } from "../../../hooks/useHackOddsIdl";
import { usePortfolio } from "../../../hooks/usePortfolio";

export function PortfolioSummary({
    balance,
    positions,
}: {
    balance: UserBalance | null;
    positions: Position[];
}) {
    const { idl } = useHackOddsIdl();
    const {
        walletConnected,
        canReadFromChain,
        positions: onchainPositions,
        shcBalance,
    } = usePortfolio(idl);

    const unrealized = positions.reduce(
        (sum, position) => sum + position.unrealized_pnl,
        0,
    );
    const realized = positions.reduce(
        (sum, position) => sum + position.realized_pnl,
        0,
    );

    const onchainShares = useMemo(
        () =>
            onchainPositions.reduce(
                (sum, position) => sum + Number(position.shares),
                0,
            ),
        [onchainPositions],
    );

    const useOnchain = walletConnected && canReadFromChain;
    const displayedOpenPositions = useOnchain
        ? onchainPositions.length
        : positions.length;
    const displayedBalance = useOnchain
        ? shcBalance.uiAmount
        : balance?.balance ?? 0;
    const tertiaryLabel = useOnchain ? "On-chain Shares" : "PnL (R + U)";
    const tertiaryValue = useOnchain
        ? formatCredits(onchainShares)
        : formatCredits(realized + unrealized);
    const sourceLabel = useOnchain ? "On-chain wallet" : "Indexed cache";

    return (
        <Card>
            <CardTitle>Portfolio Summary</CardTitle>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <Metric
                    label="Credits Balance"
                    value={`${formatCredits(displayedBalance)}`}
                />
                <Metric
                    label="Open Positions"
                    value={`${displayedOpenPositions}`}
                />
                <Metric
                    label={tertiaryLabel}
                    value={tertiaryValue}
                />
            </div>
            <p className="mt-3 text-xs text-slate-500">Source: {sourceLabel}</p>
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

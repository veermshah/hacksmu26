"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ExplorerLink } from "@/components/ui/explorer-link";
import { formatDateTime } from "@/lib/format";

type ProgramTransaction = {
    signature: string;
    blockTime: number | null;
    error: boolean;
};

interface ProgramTransactionsCardProps {
    initialTransactions: ProgramTransaction[];
    initialCursor: string | null;
}

export function ProgramTransactionsCard({
    initialTransactions,
    initialCursor,
}: ProgramTransactionsCardProps) {
    const [transactions, setTransactions] = useState(initialTransactions);
    const [cursor, setCursor] = useState<string | null>(initialCursor);
    const [loadingMore, setLoadingMore] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);

    const onLoadMore = async () => {
        if (!cursor || loadingMore) {
            return;
        }

        try {
            setLoadingMore(true);
            setLoadError(null);

            const params = new URLSearchParams({
                cursor,
                limit: "25",
            });
            const response = await fetch(`/api/program-transactions?${params.toString()}`, {
                method: "GET",
                cache: "no-store",
            });

            if (!response.ok) {
                throw new Error("Could not load more transactions.");
            }

            const data = (await response.json()) as {
                transactions: ProgramTransaction[];
                nextCursor: string | null;
            };

            setTransactions((prev) => [...prev, ...data.transactions]);
            setCursor(data.nextCursor);
        } catch (error) {
            setLoadError(
                error instanceof Error
                    ? error.message
                    : "Could not load more transactions.",
            );
        } finally {
            setLoadingMore(false);
        }
    };

    return (
        <Card>
            <CardTitle>Smart Contract Transactions</CardTitle>
            <div className="mt-4 space-y-2">
                {transactions.length === 0 ? (
                    <EmptyState
                        title="No on-chain transactions found"
                        description="No signatures were returned for the configured HackOdds program yet."
                    />
                ) : null}

                {transactions.map((tx) => (
                    <div
                        key={tx.signature}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2"
                    >
                        <div>
                            <p className="text-sm font-mono">{tx.signature}</p>
                            <p className="text-xs text-slate-400">
                                {tx.blockTime
                                    ? formatDateTime(
                                          new Date(tx.blockTime * 1000).toISOString(),
                                      )
                                    : "Unknown timestamp"}
                                {tx.error ? " | Failed" : " | Confirmed"}
                            </p>
                        </div>
                        <ExplorerLink
                            type="tx"
                            value={tx.signature}
                            label="View on Explorer"
                        />
                    </div>
                ))}
            </div>

            <div className="mt-4 flex items-center gap-3">
                <Button
                    type="button"
                    variant="secondary"
                    onClick={onLoadMore}
                    disabled={!cursor || loadingMore}
                >
                    {loadingMore ? "Loading..." : cursor ? "Load More" : "No More"}
                </Button>
                {loadError ? (
                    <p className="text-sm text-rose-300">{loadError}</p>
                ) : null}
            </div>
        </Card>
    );
}

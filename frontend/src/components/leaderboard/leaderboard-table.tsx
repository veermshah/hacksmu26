import { Crown, Trophy } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { displayNameFor, formatCredits, formatSignedCredits } from "@/components/ui/format";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import type { LeaderboardRow } from "@/types/app";

const PODIUM = ["text-[#f5c542]", "text-[#c4ccd8]", "text-[#d99059]"];

export function LeaderboardTable({ rows, viewerWallet }: { rows: LeaderboardRow[]; viewerWallet: string | null }) {
    if (rows.length === 0) {
        return (
            <EmptyState
                icon={Trophy}
                title="No rankings yet"
                description="Rankings appear once players start trading."
            />
        );
    }

    const viewerRow = viewerWallet ? rows.find((r) => r.wallet === viewerWallet) : undefined;

    return (
        <div className="space-y-4">
            {viewerRow ? (
                <div className="flex items-center justify-between gap-4 rounded-card border border-accent-ink/40 bg-accent-soft px-5 py-4">
                    <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-accent-ink">Your rank</p>
                        <p className="tabular font-display text-3xl font-bold">#{viewerRow.rank}</p>
                    </div>
                    <dl className="flex gap-6 text-right">
                        <div>
                            <dt className="text-xs text-muted">Balance</dt>
                            <dd className="tabular font-semibold">{formatCredits(viewerRow.balance)}</dd>
                        </div>
                        <div>
                            <dt className="text-xs text-muted">P&amp;L</dt>
                            <dd className={cn("tabular font-semibold", viewerRow.pnl >= 0 ? "text-yes" : "text-no")}>
                                {formatSignedCredits(viewerRow.pnl)}
                            </dd>
                        </div>
                    </dl>
                </div>
            ) : null}

            <div className="overflow-hidden rounded-card border border-line bg-surface">
                <table className="w-full text-sm">
                    <caption className="sr-only">Players ranked by credit balance</caption>
                    <thead className="border-b border-line text-xs text-faint">
                        <tr>
                            <th scope="col" className="w-14 py-3 pl-4 text-left font-medium">
                                Rank
                            </th>
                            <th scope="col" className="py-3 text-left font-medium">
                                Player
                            </th>
                            <th scope="col" className="py-3 text-right font-medium">
                                Balance
                            </th>
                            <th scope="col" className="hidden py-3 pr-4 text-right font-medium sm:table-cell">
                                P&amp;L
                            </th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                        {rows.map((row) => {
                            const isViewer = row.wallet === viewerWallet;
                            const name = displayNameFor(row);
                            return (
                                <tr
                                    key={row.wallet}
                                    aria-current={isViewer ? "true" : undefined}
                                    className={cn(isViewer && "bg-accent-soft")}
                                >
                                    <td className="tabular py-3 pl-4 font-display font-bold">
                                        {row.rank <= 3 ? (
                                            <span className={cn("inline-flex items-center gap-1", PODIUM[row.rank - 1])}>
                                                <Crown className="size-4" aria-hidden />
                                                {row.rank}
                                            </span>
                                        ) : (
                                            <span className="text-muted">{row.rank}</span>
                                        )}
                                    </td>
                                    <td className="py-3">
                                        <span className="flex min-w-0 items-center gap-2.5">
                                            <Avatar name={name} />
                                            <span className="truncate font-medium">{name}</span>
                                            {isViewer ? <span className="text-xs font-semibold text-accent-ink">You</span> : null}
                                        </span>
                                    </td>
                                    <td className="tabular py-3 pr-4 text-right font-semibold sm:pr-0">{formatCredits(row.balance)}</td>
                                    <td
                                        className={cn(
                                            "tabular hidden py-3 pr-4 text-right sm:table-cell",
                                            row.pnl >= 0 ? "text-yes" : "text-no",
                                        )}
                                    >
                                        {formatSignedCredits(row.pnl)}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

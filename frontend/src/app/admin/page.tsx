import Link from "next/link";
import {
    closeMarketAction,
    resolveMarketAction,
} from "@/actions/admin-actions";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { ExplorerAddress, ExplorerLink } from "@/components/ui/explorer-link";
import { MarketTable } from "@/components/market/market-table";
import { getDashboardData, getUsers } from "@/services/markets.service";

const PROGRAM_ID = process.env.NEXT_PUBLIC_HACKODDS_PROGRAM_ID ?? null;
const SHC_MINT = process.env.NEXT_PUBLIC_SHC_MINT ?? null;

export default async function AdminPage() {
    const [{ markets, outcomes }, users] = await Promise.all([
        getDashboardData(),
        getUsers(),
    ]);

    return (
        <div className="space-y-6">
            <Card>
                <div className="flex items-center justify-between gap-3">
                    <div>
                        <CardTitle>Admin Control Panel</CardTitle>
                        <CardDescription className="mt-1">
                            Create markets, monitor users, and resolve events
                            manually.
                        </CardDescription>
                    </div>
                    <Link href="/admin/markets/new">
                        <Button>Create Market</Button>
                    </Link>
                </div>
            </Card>

            <Card>
                <CardTitle>On-Chain Infrastructure</CardTitle>
                <CardDescription className="mt-1">
                    Solana devnet — verify program and token accounts on Explorer.
                </CardDescription>
                <div className="mt-4 space-y-3">
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-sm">
                        <div>
                            <p className="text-xs text-slate-400">HackOdds Program</p>
                            <p className="mt-0.5 font-mono text-xs text-slate-300">
                                {PROGRAM_ID ?? <span className="text-slate-500">not configured</span>}
                            </p>
                        </div>
                        <ExplorerLink type="contract" value={PROGRAM_ID} label="View Contract" />
                    </div>
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-sm">
                        <div>
                            <p className="text-xs text-slate-400">SHC Mint</p>
                            <p className="mt-0.5 font-mono text-xs text-slate-300">
                                {SHC_MINT ?? <span className="text-slate-500">not configured</span>}
                            </p>
                        </div>
                        <ExplorerLink type="mint" value={SHC_MINT} label="View Mint" />
                    </div>
                </div>
            </Card>

            <Card>
                <CardTitle>Users</CardTitle>
                <div className="mt-4 space-y-2 text-sm">
                    {users.map((user) => (
                        <div
                            key={user.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2"
                        >
                            <p className="font-medium">{user.username}</p>
                            <ExplorerAddress value={user.wallet_address} type="account" />
                        </div>
                    ))}
                </div>
            </Card>

            <Card>
                <CardTitle>Markets</CardTitle>
                <div className="mt-4">
                    <MarketTable markets={markets} outcomes={outcomes} />
                </div>
                <div className="mt-4 space-y-3">
                    {markets.map((market) => {
                        const marketOutcomes = outcomes.filter(
                            (outcome) => outcome.market_id === market.id,
                        );
                        const defaultWinner = marketOutcomes[0]?.id ?? "";

                        return (
                            <div
                                key={market.id}
                                className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-sm"
                            >
                                <p className="font-medium">{market.title}</p>
                                <div className="mt-3 flex flex-wrap gap-2">
                                    <Link
                                        href={`/admin/markets/${market.id}/edit`}
                                    >
                                        <Button variant="secondary" size="sm">
                                            Edit
                                        </Button>
                                    </Link>

                                    <form
                                        action={closeMarketAction.bind(
                                            null,
                                            market.id,
                                        )}
                                    >
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            type="submit"
                                        >
                                            Close
                                        </Button>
                                    </form>

                                    <form action={resolveMarketAction}>
                                        <input
                                            type="hidden"
                                            name="marketId"
                                            value={market.id}
                                        />
                                        <input
                                            type="hidden"
                                            name="resolverId"
                                            value="00000000-0000-0000-0000-000000000001"
                                        />
                                        <input
                                            type="hidden"
                                            name="winningOutcomeId"
                                            value={defaultWinner}
                                        />
                                        <input
                                            type="hidden"
                                            name="resolutionNotes"
                                            value="Resolved by admin with public source verification."
                                        />
                                        <input
                                            type="hidden"
                                            name="resolutionSourceUrl"
                                            value="https://example.com/source"
                                        />
                                        <Button
                                            variant="danger"
                                            size="sm"
                                            type="submit"
                                        >
                                            Resolve
                                        </Button>
                                    </form>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </Card>
        </div>
    );
}

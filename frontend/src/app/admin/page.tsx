import Link from "next/link";
import {
    closeMarketAction,
} from "@/actions/admin-actions";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { ExplorerAddress, ExplorerLink } from "@/components/ui/explorer-link";
import { MarketTable } from "@/components/market/market-table";
import { StatusBadge } from "@/components/market/status-badge";
import { getCurrentUser } from "@/services/auth.service";
import { getDashboardData, getUsers } from "@/services/markets.service";

const PROGRAM_ID = process.env.NEXT_PUBLIC_HACKODDS_PROGRAM_ID ?? null;
const SHC_MINT = process.env.NEXT_PUBLIC_SHC_MINT ?? null;

export default async function AdminPage() {
    const [currentUser, { markets, outcomes }, users] = await Promise.all([
        getCurrentUser(),
        getDashboardData(),
        getUsers(),
    ]);
    const visibleMarkets = markets.filter(
        (market) =>
            market.created_by === currentUser.id ||
            market.resolver_user_id === currentUser.id,
    );

    return (
        <div className="space-y-6">
            <Card>
                <div className="flex items-center justify-between gap-3">
                    <div>
                        <CardTitle>Admin Control Panel</CardTitle>
                        <CardDescription className="mt-1">
                            Creator and resolver workflow for the connected wallet.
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
                <CardTitle>Your Markets</CardTitle>
                <CardDescription className="mt-1">
                    You only see markets where you are the creator or the assigned resolver.
                </CardDescription>
                <div className="mt-4">
                    <MarketTable markets={visibleMarkets} outcomes={outcomes} />
                </div>
                <div className="mt-4 space-y-3">
                    {visibleMarkets.map((market) => {
                        const isCreator = market.created_by === currentUser.id;
                        const isResolver = market.resolver_user_id === currentUser.id;
                        return (
                            <div
                                key={market.id}
                                className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-sm"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div>
                                        <p className="font-medium">{market.title}</p>
                                        <p className="mt-1 text-xs text-slate-400">
                                            Creator:{" "}
                                            {users.find((user) => user.id === market.created_by)
                                                ?.username ?? "Unknown"}{" "}
                                            | Resolver:{" "}
                                            {market.resolver_user_id
                                                ? users.find(
                                                      (user) =>
                                                          user.id ===
                                                          market.resolver_user_id,
                                                  )?.username ?? "Unknown"
                                                : "Unassigned"}
                                        </p>
                                        <p className="mt-1 text-xs text-slate-500">
                                            Creator attested:{" "}
                                            {market.creator_attestation_accepted
                                                ? "Yes"
                                                : "No"}{" "}
                                            | Resolver attested:{" "}
                                            {market.resolver_attestation_accepted
                                                ? "Yes"
                                                : "No"}
                                        </p>
                                    </div>
                                    <StatusBadge status={market.status} />
                                </div>
                                <div className="mt-3 flex flex-wrap gap-2">
                                    {isCreator ? (
                                        <Link
                                            href={`/admin/markets/${market.id}/edit`}
                                        >
                                            <Button variant="secondary" size="sm">
                                                Edit
                                            </Button>
                                        </Link>
                                    ) : null}
                                    <Link href={`/markets/${market.slug}`}>
                                        <Button variant="outline" size="sm">
                                            {isResolver && market.status === "closed"
                                                ? "Resolve market"
                                                : "Open workflow"}
                                        </Button>
                                    </Link>

                                    {isResolver ? (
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
                                    ) : null}
                                </div>
                                <p className="mt-3 text-xs text-slate-500">
                                    {isResolver
                                        ? "As resolver, you can close the market when trading should end and submit the final resolution from the market page."
                                        : "As creator, you can edit the market before it goes live, but only the assigned resolver can close or resolve it."}
                                </p>
                            </div>
                        );
                    })}
                    {visibleMarkets.length === 0 ? (
                        <p className="text-sm text-slate-400">
                            No markets are assigned to the connected wallet yet.
                        </p>
                    ) : null}
                </div>
            </Card>
        </div>
    );
}

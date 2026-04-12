import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/market/status-badge";
import { FairnessAttestation } from "@/components/admin/fairness-attestation";
import { getCurrentUser } from "@/services/auth.service";
import {
    getAssignedResolverMarkets,
    getUsers,
} from "@/services/markets.service";
import { formatDateTime } from "@/lib/format";

export default async function ResolverPage() {
    const currentUser = await getCurrentUser();
    const [{ markets }, users] = await Promise.all([
        getAssignedResolverMarkets(currentUser.id),
        getUsers(),
    ]);
    const userMap = new Map(users.map((user) => [user.id, user.username]));

    return (
        <div className="space-y-6">
            <Card>
                <CardTitle>Assigned to Resolve</CardTitle>
                <CardDescription className="mt-1">
                    Review assigned markets, accept the fairness attestation, and submit resolutions after markets close.
                </CardDescription>
            </Card>

            {markets.length === 0 ? (
                <Card>
                    <CardTitle>No assigned markets</CardTitle>
                    <CardDescription className="mt-2">
                        Once a market assigns you as resolver, it will appear here.
                    </CardDescription>
                </Card>
            ) : null}

            {markets.map((market) => (
                <Card key={market.id}>
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <CardTitle>{market.title}</CardTitle>
                            <CardDescription className="mt-2">
                                Created by {userMap.get(market.created_by) ?? "Unknown user"}.
                            </CardDescription>
                        </div>
                        <StatusBadge status={market.status} />
                    </div>
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                        <Info label="Close time" value={formatDateTime(market.close_time)} />
                        <Info
                            label="Creator attested"
                            value={market.creator_attestation_accepted ? "Yes" : "No"}
                        />
                        <Info
                            label="Resolver attested"
                            value={market.resolver_attestation_accepted ? "Yes" : "No"}
                        />
                        <Info label="Resolution source" value={market.resolution_source} />
                    </div>
                    <div className="mt-4 flex flex-wrap items-center gap-3">
                        {!market.resolver_attestation_accepted ? (
                            <FairnessAttestation
                                marketId={market.id}
                                role="resolver"
                                accepted={false}
                                helperText="Accepting enables this market to go live once the creator has also attested."
                            />
                        ) : null}
                        <Link href={`/markets/${market.slug}`}>
                            <Button variant="secondary">Open market</Button>
                        </Link>
                    </div>
                </Card>
            ))}
        </div>
    );
}

function Info({ label, value }: { label: string; value: string }) {
    return (
        <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
            <p className="text-xs text-slate-400">{label}</p>
            <p className="mt-1 text-sm">{value}</p>
        </div>
    );
}

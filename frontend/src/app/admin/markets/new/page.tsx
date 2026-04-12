import Link from "next/link";
import { AdminMarketForm } from "@/components/admin/admin-market-form";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/services/auth.service";
import { getUsers } from "@/services/markets.service";
import { isUuid } from "@/lib/uuid";

export default async function AdminNewMarketPage() {
    const [currentUser, users] = await Promise.all([getCurrentUser(), getUsers()]);
    const canCreateInSupabase = isUuid(currentUser.id);
    const eligibleResolvers = users.filter(
        (user) => isUuid(user.id) && user.id !== currentUser.id,
    );

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <h1 className="text-2xl font-semibold">Create Market</h1>
                <Link href="/admin">
                    <Button variant="secondary">Back to Admin</Button>
                </Link>
            </div>
            <Card>
                <CardTitle>New Market Form</CardTitle>
                <div className="mt-4">
                    {!canCreateInSupabase ? (
                        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100">
                            This connected wallet is not provisioned as a real Supabase user yet, so market creation is blocked.
                            Reconnect after wallet auto-provisioning is fixed, or add the wallet manually to the `users` table.
                        </div>
                    ) : (
                        <AdminMarketForm
                            users={eligibleResolvers}
                            currentUserId={currentUser.id}
                        />
                    )}
                </div>
            </Card>
        </div>
    );
}

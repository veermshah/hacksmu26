import { notFound } from "next/navigation";
import { AdminMarketEditForm } from "@/components/admin/admin-market-edit-form";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { getMarketById } from "@/services/markets.service";

export default async function AdminEditMarketPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const { id } = await params;
    const market = await getMarketById(id);

    if (!market) {
        notFound();
    }

    return (
        <Card className="space-y-4">
            <CardTitle>Edit Market</CardTitle>
            <CardDescription className="mt-2">
                Question, source of truth, and close time should be locked once
                trading begins.
            </CardDescription>
            <AdminMarketEditForm market={market} />
        </Card>
    );
}

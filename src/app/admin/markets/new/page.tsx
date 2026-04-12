import Link from "next/link";
import { AdminMarketForm } from "@/components/admin/admin-market-form";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";

export default function AdminNewMarketPage() {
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
                    <AdminMarketForm />
                </div>
            </Card>
        </div>
    );
}

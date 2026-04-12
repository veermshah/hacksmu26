import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFoundPage() {
    return (
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center">
            <h1 className="text-2xl font-bold">Market not found</h1>
            <p className="text-slate-400">
                That page does not exist or has been archived.
            </p>
            <Link href="/markets">
                <Button>Back to Markets</Button>
            </Link>
        </div>
    );
}

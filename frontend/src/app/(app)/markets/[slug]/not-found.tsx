import Link from "next/link";
import { SearchX } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default function MarketNotFound() {
    return (
        <EmptyState
            icon={SearchX}
            title="Market not found"
            description="This market doesn’t exist or the link is wrong."
            action={
                <Link href="/events" className={buttonVariants()}>
                    Browse events
                </Link>
            }
        />
    );
}

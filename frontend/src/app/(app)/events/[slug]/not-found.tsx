import Link from "next/link";
import { CalendarX } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default function EventNotFound() {
    return (
        <EmptyState
            icon={CalendarX}
            title="Event not found"
            description="Check the link with your organizer, or join with an invite code."
            action={
                <Link href="/events" className={buttonVariants()}>
                    Browse events
                </Link>
            }
        />
    );
}

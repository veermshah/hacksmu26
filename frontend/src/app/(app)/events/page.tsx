import { connection } from "next/server";
import type { Metadata } from "next";
import { CalendarX } from "lucide-react";
import { listEvents } from "@/data/events";
import { PageHeader } from "@/components/ui/page-header";
import { SectionHeading } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { eventPhase } from "@/components/ui/format";
import { EventCard } from "@/components/event/event-card";
import { JoinCodeForm } from "@/components/event/join-code-form";

export const metadata: Metadata = { title: "Events" };

export default async function EventsPage() {
    await connection();
    const events = await listEvents();
    const groups = {
        live: events.filter((e) => eventPhase(e.startsAt, e.endsAt) === "live"),
        upcoming: events.filter((e) => eventPhase(e.startsAt, e.endsAt) === "upcoming"),
        ended: events.filter((e) => eventPhase(e.startsAt, e.endsAt) === "ended"),
    };

    return (
        <div>
            <PageHeader title="Events" description="Pick an event to see its markets, or join one with an invite code." />
            <JoinCodeForm className="mb-10 max-w-lg" />
            {events.length === 0 ? (
                <EmptyState
                    icon={CalendarX}
                    title="No events yet"
                    description="Events appear here once an organizer creates one."
                />
            ) : (
                <div className="space-y-10">
                    {(
                        [
                            ["live", "Live now"],
                            ["upcoming", "Upcoming"],
                            ["ended", "Past events"],
                        ] as const
                    ).map(([key, title]) =>
                        groups[key].length ? (
                            <section key={key} aria-label={title}>
                                <SectionHeading title={title} />
                                <div className="grid gap-3 md:grid-cols-2">
                                    {groups[key].map((event) => (
                                        <EventCard key={event.slug} event={event} />
                                    ))}
                                </div>
                            </section>
                        ) : null,
                    )}
                </div>
            )}
        </div>
    );
}

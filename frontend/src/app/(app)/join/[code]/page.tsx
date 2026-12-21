import type { Metadata } from "next";
import { getEventByInvite } from "@/data/events";
import { EmptyState } from "@/components/ui/empty-state";
import { LocalTime } from "@/components/ui/local-time";
import { EventPhaseBadge } from "@/components/event/event-card";
import { JoinGate } from "@/components/event/join-gate";
import { JoinCodeForm } from "@/components/event/join-code-form";
import { TicketX } from "lucide-react";
import type { EventSummary } from "@/types/app";

export const metadata: Metadata = { title: "Join an event" };

type Params = Promise<{ code: string }>;

function safeDecode(value: string) {
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}

export default async function JoinPage({ params }: { params: Params }) {
    const { code } = await params;
    const event = (await getEventByInvite(safeDecode(code))) as unknown as EventSummary | null;

    if (!event) {
        return (
            <div className="mx-auto max-w-md space-y-8 py-6 sm:py-12">
                <EmptyState
                    icon={TicketX}
                    title="That invite code didn’t work"
                    description="Double-check the code with your organizer and try again."
                />
                <JoinCodeForm autoFocus />
            </div>
        );
    }

    return (
        <div className="mx-auto max-w-md py-6 sm:py-12">
            <div className="rounded-card border border-line bg-surface p-6 text-center shadow-card sm:p-8">
                <p className="text-sm font-medium text-muted">You’re invited to</p>
                <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-balance">{event.name}</h1>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-sm text-muted">
                    <EventPhaseBadge event={event} />
                    <LocalTime iso={event.startsAt} end={event.endsAt} />
                </div>
                <p className="mt-5 text-muted">
                    {event.marketCount > 0
                        ? `${event.marketCount} ${event.marketCount === 1 ? "market is" : "markets are"} waiting. Get free credits and make your calls.`
                        : "Markets open during the event. Get free credits now and be ready."}
                </p>
                <div className="mt-8">
                    <JoinGate eventSlug={event.slug} eventName={event.name} />
                </div>
            </div>
        </div>
    );
}

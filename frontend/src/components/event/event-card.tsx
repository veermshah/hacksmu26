import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Badge, LiveDot } from "@/components/ui/badge";
import { eventPhase } from "@/components/ui/format";
import { LocalTime } from "@/components/ui/local-time";
import type { EventSummary } from "@/types/app";

export function EventPhaseBadge({ event }: { event: Pick<EventSummary, "startsAt" | "endsAt"> }) {
    const phase = eventPhase(event.startsAt, event.endsAt);
    if (phase === "live")
        return (
            <Badge tone="yes">
                <LiveDot />
                Live now
            </Badge>
        );
    if (phase === "upcoming") return <Badge tone="accent">Upcoming</Badge>;
    return <Badge>Ended</Badge>;
}

export function EventCard({ event }: { event: EventSummary }) {
    return (
        <Link
            href={`/events/${event.slug}`}
            className="group flex items-center gap-4 rounded-card border border-line bg-surface p-4 shadow-card transition-colors hover:border-line-strong sm:p-5"
        >
            <span
                aria-hidden
                className="grid size-12 shrink-0 place-items-center rounded-2xl bg-surface-2 font-display text-lg font-bold text-accent-ink"
            >
                {event.name.replace(/[^a-zA-Z0-9]/g, "").slice(0, 2).toUpperCase() || "EV"}
            </span>
            <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate font-semibold">{event.name}</h3>
                    <EventPhaseBadge event={event} />
                </div>
                <p className="mt-0.5 text-sm text-muted">
                    <LocalTime iso={event.startsAt} end={event.endsAt} /> · {event.marketCount}{" "}
                    {event.marketCount === 1 ? "market" : "markets"}
                </p>
            </div>
            <ChevronRight className="size-5 shrink-0 text-faint transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Link>
    );
}

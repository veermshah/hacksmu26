import { ActivityEvent } from "@/types/domain";
import { Card, CardTitle } from "@/components/ui/card";
import { formatDateTime } from "@/lib/format";

export function MarketActivityFeed({ events }: { events: ActivityEvent[] }) {
    return (
        <Card>
            <CardTitle>Market Activity</CardTitle>
            <div className="mt-4 space-y-3">
                {events.length === 0 ? (
                    <p className="text-sm text-slate-400">No activity yet.</p>
                ) : null}
                {events.map((event) => (
                    <div
                        key={event.id}
                        className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2"
                    >
                        <p className="text-sm font-medium">
                            {event.event_type.replaceAll("_", " ")}
                        </p>
                        <p className="text-xs text-slate-400">
                            {formatDateTime(event.created_at)}
                        </p>
                    </div>
                ))}
            </div>
        </Card>
    );
}

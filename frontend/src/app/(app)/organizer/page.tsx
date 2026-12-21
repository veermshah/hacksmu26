import { connection } from "next/server";
import type { Metadata } from "next";
import { getEvent, listEvents } from "@/data/events";
import { listMarkets } from "@/data/markets";
import { getViewer } from "@/components/session/server-viewer";
import { OrganizerDashboard } from "@/components/organizer/organizer-dashboard";
import type { EventDetail } from "@/types/app";

export const metadata: Metadata = { title: "Organizer" };

export default async function OrganizerPage() {
    await connection();
    const viewer = await getViewer();
    if (!viewer) {
        return <OrganizerDashboard events={[]} markets={[]} />;
    }

    const summaries = await listEvents();
    const details = (await Promise.all(summaries.map((e) => getEvent(e.slug)))).filter(
        (e): e is EventDetail => e !== null,
    );
    // Admins see every event; organizers see the events they created.
    const events = (viewer.role === "admin" ? details : details.filter((e) => e.organizerWallet === viewer.wallet)).sort(
        (a, b) => new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime(),
    );
    const slugs = new Set(events.map((e) => e.slug));
    const markets = events.length ? (await listMarkets({})).filter((m) => m.eventSlug && slugs.has(m.eventSlug)) : [];

    return <OrganizerDashboard events={events} markets={markets} />;
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { getEvent } from "@/data/events";
import { getLeaderboard } from "@/data/leaderboard";
import { PageHeader } from "@/components/ui/page-header";
import { LeaderboardTable } from "@/components/leaderboard/leaderboard-table";
import { getViewer } from "@/components/session/server-viewer";

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
    const { slug } = await params;
    const event = await getEvent(slug);
    return { title: event ? `${event.name} leaderboard` : "Leaderboard" };
}

export default async function EventLeaderboardPage({ params }: { params: Params }) {
    const { slug } = await params;
    const [event, rows, viewer] = await Promise.all([getEvent(slug), getLeaderboard({ eventSlug: slug }), getViewer()]);
    if (!event) notFound();

    return (
        <div className="mx-auto max-w-3xl">
            <PageHeader
                eyebrow={
                    <Link href={`/events/${slug}`} className="inline-flex items-center gap-1 hover:text-fg">
                        <ChevronLeft className="size-4" aria-hidden />
                        {event.name}
                    </Link>
                }
                title="Leaderboard"
                description="Ranked by credit balance in this event."
            />
            <LeaderboardTable rows={rows} viewerWallet={viewer?.wallet ?? null} />
        </div>
    );
}

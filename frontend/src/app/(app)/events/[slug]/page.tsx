import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MonitorPlay, SearchX, Trophy } from "lucide-react";
import { getEvent } from "@/data/events";
import { listMarkets } from "@/data/markets";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterTabs } from "@/components/ui/filter-tabs";
import { LocalTime } from "@/components/ui/local-time";
import { PageHeader } from "@/components/ui/page-header";
import { EventPhaseBadge } from "@/components/event/event-card";
import { MarketSearch } from "@/components/event/market-search";
import { MarketCard } from "@/components/market/market-card";
import type { MarketStatus } from "@/types/app";

type Params = Promise<{ slug: string }>;
type Search = Promise<{ [key: string]: string | string[] | undefined }>;

const STATUSES = ["open", "closed", "resolved", "all"] as const;
type StatusFilter = (typeof STATUSES)[number];
const LABELS: Record<StatusFilter, string> = { open: "Open", closed: "Closed", resolved: "Resolved", all: "All" };

function one(value: string | string[] | undefined) {
    return Array.isArray(value) ? value[0] : value;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
    const { slug } = await params;
    const event = await getEvent(slug);
    return { title: event?.name ?? "Event" };
}

export default async function EventPage({ params, searchParams }: { params: Params; searchParams: Search }) {
    const { slug } = await params;
    const search = await searchParams;
    const rawStatus = one(search.status);
    const status: StatusFilter = STATUSES.includes(rawStatus as StatusFilter) ? (rawStatus as StatusFilter) : "open";
    const q = one(search.q)?.trim() || undefined;

    const event = await getEvent(slug);
    if (!event) notFound();

    const markets = await listMarkets({
        eventSlug: slug,
        status: status === "all" ? undefined : (status as MarketStatus),
        q,
    });
    const sorted = [...markets].sort((a, b) => b.volume - a.volume);

    const tabHref = (s: StatusFilter) => {
        const next = new URLSearchParams();
        if (s !== "open") next.set("status", s);
        if (q) next.set("q", q);
        const qs = next.toString();
        return qs ? `/events/${slug}?${qs}` : `/events/${slug}`;
    };

    return (
        <div>
            <PageHeader
                eyebrow={
                    <span className="flex flex-wrap items-center gap-2">
                        <EventPhaseBadge event={event} />
                        <LocalTime iso={event.startsAt} end={event.endsAt} />
                    </span>
                }
                title={event.name}
                actions={
                    <>
                        <Link href={`/events/${slug}/leaderboard`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
                            <Trophy aria-hidden />
                            Leaderboard
                        </Link>
                        <Link href={`/events/${slug}/live`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                            <MonitorPlay aria-hidden />
                            Big screen
                        </Link>
                    </>
                }
            />

            <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <FilterTabs
                    label="Filter markets by status"
                    tabs={STATUSES.map((s) => ({ label: LABELS[s], href: tabHref(s), active: s === status }))}
                />
                <Suspense fallback={<div className="h-11 w-full rounded-xl bg-surface sm:max-w-xs" />}>
                    <MarketSearch />
                </Suspense>
            </div>

            {sorted.length ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {sorted.map((market) => (
                        <MarketCard key={market.slug} market={market} />
                    ))}
                </div>
            ) : q ? (
                <EmptyState
                    icon={SearchX}
                    title={`No markets match “${q}”`}
                    description="Try a different word, or check the other tabs."
                    action={
                        <Link href={status === "open" ? `/events/${slug}` : `/events/${slug}?status=${status}`} className={buttonVariants({ variant: "secondary" })}>
                            Clear search
                        </Link>
                    }
                />
            ) : (
                <EmptyState
                    title={status === "open" ? "No open markets right now" : `No ${LABELS[status].toLowerCase()} markets`}
                    description={
                        status === "open"
                            ? "New markets open during the event. Check back soon, or see how earlier ones turned out."
                            : "Markets show up here as the event goes on."
                    }
                    action={
                        status === "open" ? (
                            <Link href={tabHref("resolved")} className={buttonVariants({ variant: "secondary" })}>
                                See resolved markets
                            </Link>
                        ) : undefined
                    }
                />
            )}
        </div>
    );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarPlus, ExternalLink, MonitorPlay, Plus, ShieldQuestion, Trophy } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { LocalTime } from "@/components/ui/local-time";
import { EventPhaseBadge } from "@/components/event/event-card";
import { canOrganize } from "@/components/session/normalize";
import { signInHref } from "@/components/session/links";
import { useAppSession } from "@/components/session/use-app-session";
import { cn } from "@/lib/utils";
import type { EventDetail, MarketSummary } from "@/types/app";
import { CreateEventForm } from "./create-event-form";
import { CreateMarketForm } from "./create-market-form";
import { InviteShare } from "./invite-share";
import { MarketAdminList } from "./market-admin-list";

export function OrganizerDashboard({ events, markets }: { events: EventDetail[]; markets: MarketSummary[] }) {
    const session = useAppSession();
    const [selected, setSelected] = useState(events[0]?.slug ?? "");
    const [sheet, setSheet] = useState<"event" | "market" | null>(null);

    if (session.status === "loading") {
        return (
            <div className="space-y-4" role="status" aria-label="Loading">
                <Skeleton className="h-10 w-56" />
                <Skeleton className="h-40 w-full rounded-card" />
            </div>
        );
    }

    if (session.status !== "authenticated" || !session.wallet) {
        return (
            <div className="mx-auto max-w-lg">
                <PageHeader title="Run HackOdds at your event" description="Sign in with the wallet or account you’ll organize with." />
                <Link href={signInHref("/organizer")} className={buttonVariants({ size: "lg" })}>
                    Sign in
                </Link>
                <OrganizerPitch />
            </div>
        );
    }

    if (!canOrganize(session.role)) {
        return (
            <div className="mx-auto max-w-lg">
                <PageHeader title="Run HackOdds at your event" />
                <div className="rounded-card border border-line bg-surface p-6 shadow-card">
                    <ShieldQuestion className="mb-3 size-8 text-accent-ink" aria-hidden />
                    <h2 className="text-lg font-semibold">Organizer access needed</h2>
                    <p className="mt-1 text-sm text-muted">
                        A HackOdds admin approves each organizer wallet. Send them this address and refresh this page once
                        you’re approved.
                    </p>
                    <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-surface-2 p-3">
                        <code className="min-w-0 truncate text-sm">{session.wallet}</code>
                        <CopyButton value={session.wallet} label="Copy" />
                    </div>
                </div>
                <OrganizerPitch />
            </div>
        );
    }

    const event = events.find((e) => e.slug === selected) ?? events[0];
    const eventMarkets = event ? markets.filter((m) => m.eventSlug === event.slug) : [];

    return (
        <div>
            <PageHeader
                title="Organizer"
                description="Create events and markets, share the invite, and post results."
                actions={
                    <>
                        <Button variant="secondary" onClick={() => setSheet("event")}>
                            <CalendarPlus aria-hidden />
                            New event
                        </Button>
                        <Button onClick={() => setSheet("market")} disabled={!event}>
                            <Plus aria-hidden />
                            New market
                        </Button>
                    </>
                }
            />

            {!event ? (
                <EmptyState
                    icon={CalendarPlus}
                    title="Create your first event"
                    description="An event groups your markets and gives attendees one invite link."
                    action={<Button onClick={() => setSheet("event")}>New event</Button>}
                />
            ) : (
                <div className="space-y-8">
                    {events.length > 1 ? (
                        <div role="tablist" aria-label="Your events" className="-mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
                            {events.map((e) => (
                                <button
                                    key={e.slug}
                                    role="tab"
                                    type="button"
                                    aria-selected={e.slug === event.slug}
                                    onClick={() => setSelected(e.slug)}
                                    className={cn(
                                        "h-10 shrink-0 rounded-xl border px-4 text-sm font-medium whitespace-nowrap",
                                        e.slug === event.slug ? "border-accent-ink bg-accent-soft text-fg" : "border-line text-muted hover:text-fg",
                                    )}
                                >
                                    {e.name}
                                </button>
                            ))}
                        </div>
                    ) : null}

                    <section className="grid gap-4 lg:grid-cols-[1fr_380px]" aria-label={event.name}>
                        <div className="rounded-card border border-line bg-surface p-5 shadow-card">
                            <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
                                <EventPhaseBadge event={event} />
                                <LocalTime iso={event.startsAt} end={event.endsAt} />
                            </div>
                            <h2 className="mt-2 font-display text-2xl font-bold">{event.name}</h2>
                            <p className="mt-1 text-sm text-muted">
                                {eventMarkets.length} {eventMarkets.length === 1 ? "market" : "markets"}
                            </p>
                            <div className="mt-4 flex flex-wrap gap-2">
                                <Link href={`/events/${event.slug}`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
                                    <ExternalLink aria-hidden />
                                    Event page
                                </Link>
                                <Link
                                    href={`/events/${event.slug}/live`}
                                    target="_blank"
                                    className={buttonVariants({ variant: "secondary", size: "sm" })}
                                >
                                    <MonitorPlay aria-hidden />
                                    Big screen
                                </Link>
                                <Link href={`/events/${event.slug}/leaderboard`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
                                    <Trophy aria-hidden />
                                    Leaderboard
                                </Link>
                            </div>
                        </div>
                        {event.inviteCode ? (
                            <InviteShare eventName={event.name} inviteCode={event.inviteCode} />
                        ) : (
                            <p className="rounded-2xl bg-surface-2 p-4 text-sm text-muted">This event has no invite code.</p>
                        )}
                    </section>

                    <section aria-labelledby="markets-heading">
                        <div className="mb-3 flex items-center justify-between">
                            <h2 id="markets-heading" className="text-lg font-semibold">
                                Markets
                            </h2>
                            <Button size="sm" variant="ghost" onClick={() => setSheet("market")}>
                                <Plus aria-hidden />
                                Add
                            </Button>
                        </div>
                        <MarketAdminList markets={eventMarkets} />
                    </section>
                </div>
            )}

            <Sheet open={sheet === "event"} onClose={() => setSheet(null)} title="New event" className="sm:max-w-lg">
                {sheet === "event" ? <CreateEventForm /> : null}
            </Sheet>
            <Sheet open={sheet === "market"} onClose={() => setSheet(null)} title="New market" className="sm:max-w-lg">
                {sheet === "market" ? (
                    <CreateMarketForm
                        events={events.map((e) => ({ slug: e.slug, name: e.name }))}
                        defaultEventSlug={event?.slug}
                        onCreated={() => setSheet(null)}
                    />
                ) : null}
            </Sheet>
        </div>
    );
}

function OrganizerPitch() {
    return (
        <ul className="mt-8 space-y-3 text-sm text-muted">
            <li>
                <span className="font-semibold text-fg">One invite link.</span> Attendees sign in with email, Google, GitHub
                or a wallet and get free credits.
            </li>
            <li>
                <span className="font-semibold text-fg">AI-drafted markets.</span> Describe an idea and get a fair,
                resolvable market with clear rules.
            </li>
            <li>
                <span className="font-semibold text-fg">Big-screen mode.</span> Live odds and trades on the projector,
                refreshed every 5 seconds.
            </li>
        </ul>
    );
}

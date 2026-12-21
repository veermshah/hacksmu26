import { connection } from "next/server";
import Link from "next/link";
import { ArrowRight, Megaphone, Sparkles, Trophy, Zap } from "lucide-react";
import { listEvents } from "@/data/events";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionHeading } from "@/components/ui/card";
import { eventPhase } from "@/components/ui/format";
import { EventCard } from "@/components/event/event-card";
import { JoinCodeForm } from "@/components/event/join-code-form";
import type { EventSummary } from "@/types/app";

function pickEvents(events: EventSummary[]) {
    const live = events.filter((e) => eventPhase(e.startsAt, e.endsAt) === "live");
    const upcoming = events
        .filter((e) => eventPhase(e.startsAt, e.endsAt) === "upcoming")
        .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
    return { live, upcoming: upcoming.slice(0, 3) };
}

export default async function LandingPage() {
    // Live/upcoming grouping depends on the current time, so render per request.
    await connection();
    const { live, upcoming } = pickEvents(await listEvents());

    return (
        <div className="space-y-16">
            <section className="relative pt-4 sm:pt-10">
                <div
                    aria-hidden
                    className="pointer-events-none absolute -top-24 right-0 -z-10 h-72 w-72 rounded-full bg-accent-soft blur-3xl"
                />
                <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-sm text-muted">
                    <Sparkles className="size-4 text-accent-ink" aria-hidden />
                    Free to play. No real money, ever.
                </p>
                <h1 className="max-w-3xl font-display text-display font-extrabold text-balance">
                    Call what happens at your hackathon, live.
                </h1>
                <p className="mt-5 max-w-xl text-lg text-muted text-pretty">
                    HackOdds is a prediction game organizers run during their event. Everyone gets free credits, trades on
                    live odds, and climbs the leaderboard as results come in.
                </p>
                <div className="mt-8 grid max-w-2xl gap-6 sm:grid-cols-[1fr_auto] sm:items-end">
                    <JoinCodeForm />
                    <Link href="/organizer" className={buttonVariants({ variant: "outline", size: "lg" })}>
                        <Megaphone aria-hidden />
                        Run HackOdds at your event
                    </Link>
                </div>
            </section>

            <section aria-labelledby="live-events">
                <SectionHeading
                    id="live-events"
                    title={live.length ? "Live now" : "Events"}
                    action={
                        <Link href="/events" className="inline-flex items-center gap-1 text-sm font-medium text-accent-ink hover:underline">
                            All events <ArrowRight className="size-4" aria-hidden />
                        </Link>
                    }
                />
                {live.length || upcoming.length ? (
                    <div className="grid gap-3 md:grid-cols-2">
                        {[...live, ...upcoming].map((event) => (
                            <EventCard key={event.slug} event={event} />
                        ))}
                    </div>
                ) : (
                    <EmptyState
                        title="No events running right now"
                        description="When an organizer starts HackOdds at their event, it shows up here. Got an invite code? Enter it above."
                    />
                )}
            </section>

            <section aria-labelledby="how" className="rounded-card border border-line bg-surface p-6 sm:p-8">
                <h2 id="how" className="font-display text-2xl font-bold">
                    How it works
                </h2>
                <ol className="mt-6 grid gap-6 sm:grid-cols-3">
                    {[
                        {
                            icon: Zap,
                            title: "Get free credits",
                            body: "Sign in with email, Google, GitHub or a Solana wallet and get 1,000 credits once.",
                        },
                        {
                            icon: Sparkles,
                            title: "Trade on live odds",
                            body: "Buy shares in what you think will happen. Prices move as people trade, so early calls pay more.",
                        },
                        {
                            icon: Trophy,
                            title: "Win when it resolves",
                            body: "Each winning share pays 1 credit. Results settle on Solana, so anyone can check them.",
                        },
                    ].map((step, i) => (
                        <li key={step.title} className="space-y-2">
                            <span className="flex items-center gap-2 text-sm font-semibold text-accent-ink">
                                <step.icon className="size-4" aria-hidden />
                                Step {i + 1}
                            </span>
                            <h3 className="font-semibold">{step.title}</h3>
                            <p className="text-sm text-muted">{step.body}</p>
                        </li>
                    ))}
                </ol>
            </section>

            <section aria-labelledby="organizers" className="grid gap-6 sm:grid-cols-[1.2fr_1fr] sm:items-center">
                <div>
                    <h2 id="organizers" className="font-display text-2xl font-bold">
                        Built for organizers
                    </h2>
                    <p className="mt-2 text-muted">
                        Create an event, share one invite link, and put live odds on the projector. Draft fair, resolvable
                        markets with AI in seconds, then close and resolve them from your phone.
                    </p>
                </div>
                <ul className="space-y-2 text-sm">
                    {[
                        "Invite link and code for your attendees",
                        "Big-screen view that updates every 5 seconds",
                        "AI drafting with clear resolution rules",
                        "Public, verifiable results on Solana devnet",
                    ].map((item) => (
                        <li key={item} className="flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-3">
                            <span aria-hidden className="size-1.5 rounded-full bg-accent" />
                            {item}
                        </li>
                    ))}
                </ul>
            </section>
        </div>
    );
}

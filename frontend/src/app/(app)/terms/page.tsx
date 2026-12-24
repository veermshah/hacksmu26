import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Terms" };

export default function TermsPage() {
    return (
        <article className="mx-auto max-w-2xl">
            <PageHeader title="Terms" description="The short version of how HackOdds works and what you agree to by playing." />
            <div className="space-y-6 leading-relaxed text-muted [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-fg">
                <section>
                    <h2>A free game, not betting</h2>
                    <p>
                        HackOdds is a free-to-play prediction game. It is not real-money betting or gambling, and there is no
                        real-money mode.
                    </p>
                </section>
                <section>
                    <h2>Credits have no cash value</h2>
                    <p>
                        Every player gets free credits once when they sign up. Credits can’t be bought, sold, transferred to
                        other players or cashed out, and they have no monetary value. We may reset or adjust credits to fix
                        errors or abuse.
                    </p>
                </section>
                <section>
                    <h2>Markets and results</h2>
                    <p>
                        Organizers create markets and resolve them using the resolution source shown on each market. Results
                        are recorded on the Solana devnet blockchain. Organizers are responsible for resolving their markets
                        fairly; if a market can’t be resolved fairly, it may be closed.
                    </p>
                </section>
                <section>
                    <h2>Prizes</h2>
                    <p>
                        Some organizers may offer prizes for leaderboard placement at their event. Prizes are run by that
                        organizer, not HackOdds, and you must be 18 or older to receive one. Check the organizer’s rules.
                    </p>
                </section>
                <section>
                    <h2>Play fair</h2>
                    <p>
                        One account per person. Don’t use bots, multiple accounts or inside information you aren’t allowed to
                        share, and don’t try to break the service. We can suspend accounts that do.
                    </p>
                </section>
                <section>
                    <h2>No warranty</h2>
                    <p>
                        HackOdds is provided as is. We may change or stop the service at any time. These terms may change; the
                        latest version is always on this page.
                    </p>
                </section>
            </div>
        </article>
    );
}

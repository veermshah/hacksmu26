import Link from "next/link";
import { ArrowRight, BarChart3, ShieldCheck, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { DISCLAIMER_TEXT } from "@/lib/constants";

export default function LandingPage() {
    return (
        <div className="space-y-12">
            <section className="relative overflow-hidden rounded-3xl border border-cyan-500/20 bg-[radial-gradient(circle_at_top_right,rgba(34,211,238,0.2),transparent_40%),linear-gradient(135deg,#020617,#0f172a)] p-8 sm:p-12">
                <div className="absolute -left-20 top-10 h-44 w-44 rounded-full bg-cyan-500/20 blur-3xl" />
                <div className="relative max-w-3xl space-y-5">
                    <p className="inline-flex rounded-full border border-cyan-400/40 px-3 py-1 text-xs font-semibold text-cyan-300">
                        Free-to-play hackathon prediction market
                    </p>
                    <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">
                        Predict hackathon outcomes with credits, not cash.
                    </h1>
                    <p className="text-slate-300">
                        Make predictions on judging timelines, submission
                        counts, and winners. Build a portfolio, climb the
                        leaderboard, and demo market mechanics without
                        real-money risk.
                    </p>
                    <div className="flex flex-wrap gap-3">
                        <Link href="/markets">
                            <Button size="lg">
                                View Markets{" "}
                                <ArrowRight className="ml-2 h-4 w-4" />
                            </Button>
                        </Link>
                        <Link href="/portfolio">
                            <Button variant="secondary" size="lg">
                                Connect Wallet
                            </Button>
                        </Link>
                    </div>
                    <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                        {DISCLAIMER_TEXT}
                    </p>
                </div>
            </section>

            <section className="grid gap-4 md:grid-cols-3">
                <FeatureCard
                    title="Wallet-linked identities"
                    description="Use Solana wallet addresses for identity in MVP, with mock fallback for rapid demo flows."
                    icon={<Wallet className="h-5 w-5" />}
                />
                <FeatureCard
                    title="Auditable market resolution"
                    description="Every market includes source-of-truth links, rules, and manual admin resolution records."
                    icon={<ShieldCheck className="h-5 w-5" />}
                />
                <FeatureCard
                    title="Live prediction dashboard"
                    description="Track active/upcoming/resolved markets, odds, positions, and leaderboard performance."
                    icon={<BarChart3 className="h-5 w-5" />}
                />
            </section>

            <section className="rounded-3xl border border-slate-800 bg-slate-900/50 p-6">
                <h2 className="text-2xl font-semibold">How it works</h2>
                <ol className="mt-4 grid gap-3 text-sm text-slate-300 sm:grid-cols-2">
                    <li className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                        1. Connect wallet or use mock mode.
                    </li>
                    <li className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                        2. Start with free in-app credits.
                    </li>
                    <li className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                        3. Buy outcome shares in active markets.
                    </li>
                    <li className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                        4. Admin resolves markets using public source data.
                    </li>
                </ol>
            </section>
        </div>
    );
}

function FeatureCard({
    title,
    description,
    icon,
}: {
    title: string;
    description: string;
    icon: React.ReactNode;
}) {
    return (
        <Card>
            <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-300">
                {icon}
            </div>
            <CardTitle>{title}</CardTitle>
            <CardDescription className="mt-2">{description}</CardDescription>
        </Card>
    );
}

"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { PartyPopper } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { formatCredits } from "@/components/ui/format";
import { errorMessage, useTradeAdapter } from "@/components/market/use-trade-adapter";
import type { MarketDetail, PortfolioPosition } from "@/types/app";

/** Winnings ready to claim. One claim per market; useTrade needs the market detail. */
export function Claimables({ items }: { items: { position: PortfolioPosition; market: MarketDetail }[] }) {
    if (items.length === 0) return null;
    const total = items.reduce((sum, i) => sum + i.position.claimable, 0);
    return (
        <section aria-labelledby="claim-heading" className="rounded-card border border-accent-ink/40 bg-accent-soft p-5">
            <div className="mb-4 flex items-start gap-3">
                <PartyPopper className="mt-0.5 size-6 shrink-0 text-accent-ink" aria-hidden />
                <div>
                    <h2 id="claim-heading" className="font-semibold">
                        {formatCredits(total)} credits ready to claim
                    </h2>
                    <p className="text-sm text-muted">Markets you called right have resolved. Claim to add winnings to your balance.</p>
                </div>
            </div>
            <ul className="space-y-2">
                {items.map(({ position, market }) => (
                    <ClaimRow key={market.slug} position={position} market={market} />
                ))}
            </ul>
        </section>
    );
}

function ClaimRow({ position, market }: { position: PortfolioPosition; market: MarketDetail }) {
    const trade = useTradeAdapter(market);
    const { toast } = useToast();
    const router = useRouter();
    const [state, setState] = useState<"idle" | "busy" | "done">("idle");

    async function claim() {
        setState("busy");
        try {
            await trade.claim();
            setState("done");
            toast({ tone: "success", title: `Claimed ${formatCredits(position.claimable)} credits` });
            router.refresh();
        } catch (error) {
            setState("idle");
            toast({ tone: "error", title: "Couldn’t claim", description: errorMessage(error) ?? undefined });
        }
    }

    return (
        <li className="flex items-center gap-3 rounded-xl bg-surface px-4 py-3">
            <Link href={`/markets/${market.slug}`} className="min-w-0 flex-1 truncate text-sm font-medium hover:underline">
                {position.question}
            </Link>
            <Button size="sm" onClick={claim} loading={state === "busy"} disabled={state === "done"}>
                {state === "done" ? "Claimed" : `Claim ${formatCredits(position.claimable)}`}
            </Button>
        </li>
    );
}

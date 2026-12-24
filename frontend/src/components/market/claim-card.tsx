"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PartyPopper } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { formatCredits } from "@/components/ui/format";
import type { MarketDetail } from "@/types/app";
import { errorMessage, useTradeAdapter } from "./use-trade-adapter";

export function ClaimButton({
    market,
    claimable,
    size = "md",
    onClaimed,
}: {
    market: MarketDetail;
    claimable: number;
    size?: "sm" | "md" | "lg";
    onClaimed?: (amount: number) => void;
}) {
    const trade = useTradeAdapter(market);
    const { toast } = useToast();
    const router = useRouter();
    const [busy, setBusy] = useState(false);
    const [done, setDone] = useState(false);

    async function claim() {
        setBusy(true);
        try {
            await trade.claim();
            setDone(true);
            onClaimed?.(claimable);
            toast({ tone: "success", title: `Claimed ${formatCredits(claimable)} credits`, description: "Added to your balance." });
            router.refresh();
        } catch (error) {
            toast({ tone: "error", title: "Couldn’t claim", description: errorMessage(error) ?? undefined });
        } finally {
            setBusy(false);
        }
    }

    return (
        <Button size={size} onClick={claim} loading={busy} disabled={done}>
            {done ? "Claimed" : `Claim ${formatCredits(claimable)} credits`}
        </Button>
    );
}

export function ClaimCard({ market, claimable }: { market: MarketDetail; claimable: number }) {
    // After a claim the page refreshes and the server reports nothing left to claim.
    // Keep the card up, marked as claimed, so the payout doesn't just vanish.
    const [claimed, setClaimed] = useState<number | null>(null);
    if (claimed === null && !(claimable > 0)) return null;
    if (claimed !== null) {
        return (
            <div className="flex flex-col gap-4 rounded-card border border-accent-ink/40 bg-accent-soft p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                    <PartyPopper className="mt-0.5 size-6 shrink-0 text-accent-ink" aria-hidden />
                    <div>
                        <p className="font-semibold">You called it.</p>
                        <p className="text-sm text-muted">{formatCredits(claimed)} credits were added to your balance.</p>
                    </div>
                </div>
                <Button disabled>Claimed</Button>
            </div>
        );
    }
    return (
        <div className="flex flex-col gap-4 rounded-card border border-accent-ink/40 bg-accent-soft p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
                <PartyPopper className="mt-0.5 size-6 shrink-0 text-accent-ink" aria-hidden />
                <div>
                    <p className="font-semibold">You called it.</p>
                    <p className="text-sm text-muted">
                        Your winning shares pay {formatCredits(claimable)} credits. Claim them to add them to your balance.
                    </p>
                </div>
            </div>
            <ClaimButton market={market} claimable={claimable} onClaimed={setClaimed} />
        </div>
    );
}

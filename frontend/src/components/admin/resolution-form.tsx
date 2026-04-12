"use client";

import { useState, useTransition } from "react";
import type { MarketOutcome } from "@/types/domain";
import { submitMarketResolutionAction } from "@/actions/admin-actions";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";

export function ResolutionForm({
    marketId,
    outcomes,
}: {
    marketId: string;
    outcomes: MarketOutcome[];
}) {
    const [winningOutcomeId, setWinningOutcomeId] = useState(outcomes[0]?.id ?? "");
    const [notes, setNotes] = useState("");
    const [sourceUrl, setSourceUrl] = useState("");
    const [message, setMessage] = useState<string | null>(null);
    const [isPending, startTransition] = useTransition();

    return (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <h3 className="text-sm font-semibold text-slate-100">Submit resolution</h3>
            <p className="mt-2 text-sm text-slate-400">
                This is the explicit market resolution workflow. Choose the winning outcome, explain why, and attach a public source if you have one.
            </p>
            <div className="mt-4 space-y-4">
                <div>
                    <label className="mb-1 block text-xs text-slate-400">
                        Winning outcome
                    </label>
                    <Select
                        value={winningOutcomeId}
                        onChange={(event) => setWinningOutcomeId(event.target.value)}
                    >
                        {outcomes.map((outcome) => (
                            <option key={outcome.id} value={outcome.id}>
                                {outcome.label}
                            </option>
                        ))}
                    </Select>
                </div>
                <div>
                    <label className="mb-1 block text-xs text-slate-400">
                        Resolution notes
                    </label>
                    <Textarea
                        value={notes}
                        onChange={(event) => setNotes(event.target.value)}
                        placeholder="Summarize the evidence and how the rules were applied."
                    />
                </div>
                <div>
                    <label className="mb-1 block text-xs text-slate-400">
                        Public source URL
                    </label>
                    <Input
                        value={sourceUrl}
                        onChange={(event) => setSourceUrl(event.target.value)}
                        placeholder="https://..."
                    />
                </div>
                <Button
                    type="button"
                    disabled={isPending || !winningOutcomeId || !notes.trim()}
                    onClick={() =>
                        startTransition(async () => {
                            const result = await submitMarketResolutionAction({
                                marketId,
                                winningOutcomeId,
                                resolutionNotes: notes,
                                resolutionSourceUrl: sourceUrl,
                            });
                            setMessage(result.message);
                        })
                    }
                >
                    {isPending ? "Submitting..." : "Submit resolution"}
                </Button>
                {message ? <p className="text-sm text-slate-300">{message}</p> : null}
                <p className="text-xs text-slate-500">
                    TODO: trigger downstream payout distribution once the app-side resolution workflow is finalized.
                </p>
            </div>
        </div>
    );
}

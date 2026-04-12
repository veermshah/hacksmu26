"use client";

import { useTransition, useState } from "react";
import { acknowledgeMarketFairnessAction } from "@/actions/admin-actions";
import { Button } from "@/components/ui/button";

export const FAIRNESS_ATTESTATION_TEXT =
    "I acknowledge that I must not manipulate, bias, or misreport this market's outcome, and that I will follow the published resolution rules and source of truth.";

export function FairnessAttestation({
    marketId,
    role,
    disabled,
    accepted,
    helperText,
}: {
    marketId: string;
    role: "creator" | "resolver";
    disabled?: boolean;
    accepted: boolean;
    helperText?: string;
}) {
    const [checked, setChecked] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const [isPending, startTransition] = useTransition();

    const label = role === "creator" ? "Accept creator attestation" : "Accept resolver attestation";

    return (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <h3 className="text-sm font-semibold text-slate-100">{label}</h3>
            <p className="mt-2 text-sm leading-6 text-slate-300">
                {FAIRNESS_ATTESTATION_TEXT}
            </p>
            {helperText ? (
                <p className="mt-2 text-xs text-slate-400">{helperText}</p>
            ) : null}
            <label className="mt-4 flex items-start gap-3 text-sm text-slate-200">
                <input
                    type="checkbox"
                    checked={accepted || checked}
                    disabled={accepted || disabled || isPending}
                    onChange={(event) => setChecked(event.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-slate-600 bg-slate-950 text-cyan-400"
                />
                <span>I agree to the fairness attestation above.</span>
            </label>
            <Button
                type="button"
                className="mt-4"
                disabled={accepted || disabled || isPending || !checked}
                onClick={() =>
                    startTransition(async () => {
                        const result = await acknowledgeMarketFairnessAction(
                            marketId,
                            role,
                        );
                        setMessage(result.message);
                    })
                }
            >
                {accepted ? "Already accepted" : isPending ? "Saving..." : "Accept attestation"}
            </Button>
            {message ? <p className="mt-3 text-sm text-slate-300">{message}</p> : null}
        </div>
    );
}

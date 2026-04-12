"use client";

import { useState, useTransition } from "react";
import { Market } from "@/types/domain";
import { updateMarketAction } from "@/actions/admin-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export function AdminMarketEditForm({ market }: { market: Market }) {
    const [message, setMessage] = useState<string | null>(null);
    const [isPending, startTransition] = useTransition();

    const onSubmit = (formData: FormData) => {
        startTransition(async () => {
            const result = await updateMarketAction(formData);
            setMessage(result.message);
        });
    };

    const editableStatuses = ["draft", "pending_attestation", "upcoming"] as const;
    const canEdit = editableStatuses.includes(market.status as "draft" | "pending_attestation" | "upcoming");

    return (
        <form
            action={onSubmit}
            className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-5"
        >
            <input type="hidden" name="marketId" value={market.id} />
            <div>
                <label
                    htmlFor="title"
                    className="mb-1 block text-xs text-slate-400"
                >
                    Title
                </label>
                <Input
                    id="title"
                    name="title"
                    defaultValue={market.title}
                    required
                />
            </div>
            <div>
                <label
                    htmlFor="description"
                    className="mb-1 block text-xs text-slate-400"
                >
                    Description
                </label>
                <Textarea
                    id="description"
                    name="description"
                    defaultValue={market.description}
                    required
                />
            </div>
            <Button
                type="submit"
                disabled={isPending || !canEdit}
            >
                {isPending ? "Saving..." : "Save Market"}
            </Button>
            {!canEdit ? (
                <p className="text-xs text-amber-300">
                    Only draft or pre-live markets can be edited.
                </p>
            ) : null}
            {message ? (
                <p className="text-sm text-slate-300">{message}</p>
            ) : null}
        </form>
    );
}

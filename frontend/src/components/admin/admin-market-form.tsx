"use client";

import { useState, useTransition } from "react";
import { createMarketAction } from "@/actions/admin-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export function AdminMarketForm() {
    const [message, setMessage] = useState<string | null>(null);
    const [isPending, startTransition] = useTransition();

    const onSubmit = (formData: FormData) => {
        startTransition(async () => {
            const result = await createMarketAction(formData);
            setMessage(result.message);
        });
    };

    return (
        <form
            action={onSubmit}
            className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-5"
        >
            <div>
                <label
                    className="mb-1 block text-xs text-slate-400"
                    htmlFor="title"
                >
                    Market title
                </label>
                <Input id="title" name="title" required />
            </div>

            <div>
                <label
                    className="mb-1 block text-xs text-slate-400"
                    htmlFor="description"
                >
                    Description
                </label>
                <Textarea id="description" name="description" required />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
                <div>
                    <label
                        className="mb-1 block text-xs text-slate-400"
                        htmlFor="marketType"
                    >
                        Market type
                    </label>
                    <Select
                        id="marketType"
                        name="marketType"
                        defaultValue="binary"
                    >
                        <option value="binary">Binary (YES / NO)</option>
                        <option value="multi">Multi-outcome</option>
                    </Select>
                </div>

                <div>
                    <label
                        className="mb-1 block text-xs text-slate-400"
                        htmlFor="closeTime"
                    >
                        Close time
                    </label>
                    <Input
                        id="closeTime"
                        name="closeTime"
                        type="datetime-local"
                        required
                    />
                </div>
            </div>

            <div>
                <label
                    className="mb-1 block text-xs text-slate-400"
                    htmlFor="outcomes"
                >
                    Outcomes (comma separated)
                </label>
                <Input
                    id="outcomes"
                    name="outcomes"
                    placeholder="Yes, No"
                    required
                />
            </div>

            <div>
                <label
                    className="mb-1 block text-xs text-slate-400"
                    htmlFor="resolutionSource"
                >
                    Resolution source
                </label>
                <Input id="resolutionSource" name="resolutionSource" required />
            </div>

            <div>
                <label
                    className="mb-1 block text-xs text-slate-400"
                    htmlFor="resolutionRules"
                >
                    Resolution rules
                </label>
                <Textarea
                    id="resolutionRules"
                    name="resolutionRules"
                    required
                />
            </div>

            <Button type="submit" className="w-full" disabled={isPending}>
                {isPending ? "Saving..." : "Create market"}
            </Button>
            {message ? (
                <p className="text-sm text-slate-300">{message}</p>
            ) : null}
        </form>
    );
}

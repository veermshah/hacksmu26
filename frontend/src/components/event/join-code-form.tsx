"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Accepts a bare invite code or a pasted invite link. */
export function parseInviteCode(input: string): string {
    const trimmed = input.trim();
    const fromLink = trimmed.match(/\/join\/([^/?#\s]+)/);
    return (fromLink ? fromLink[1] : trimmed).replace(/\s+/g, "");
}

export function JoinCodeForm({ className, autoFocus }: { className?: string; autoFocus?: boolean }) {
    const router = useRouter();
    const id = useId();
    const [value, setValue] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    function onSubmit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const code = parseInviteCode(value);
        if (!code) {
            setError("Enter the invite code from your organizer.");
            return;
        }
        setBusy(true);
        router.push(`/join/${encodeURIComponent(code)}`);
    }

    return (
        <form onSubmit={onSubmit} className={cn("w-full", className)} noValidate>
            <label htmlFor={id} className="mb-2 block text-sm font-medium text-muted">
                Have an invite code?
            </label>
            <div className="flex gap-2">
                <input
                    id={id}
                    value={value}
                    onChange={(e) => {
                        setValue(e.target.value);
                        setError(null);
                    }}
                    autoFocus={autoFocus}
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder="e.g. HACKUTD"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? `${id}-error` : undefined}
                    className="h-12 min-w-0 flex-1 rounded-xl border border-line-strong bg-surface-2 px-4 font-mono text-base tracking-wider text-fg uppercase placeholder:font-sans placeholder:tracking-normal placeholder:normal-case placeholder:text-faint focus-visible:border-accent-ink focus-visible:outline-none"
                />
                <Button type="submit" size="lg" loading={busy}>
                    Join
                    <ArrowRight aria-hidden />
                </Button>
            </div>
            {error ? (
                <p id={`${id}-error`} role="alert" className="mt-2 text-sm text-no">
                    {error}
                </p>
            ) : null}
        </form>
    );
}

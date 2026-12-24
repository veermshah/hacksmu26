"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { errorMessage } from "@/components/market/use-trade-adapter";
import { InviteShare } from "./invite-share";
import { useOrganizerAdapter } from "./use-organizer-adapter";

function toLocalInput(date: Date) {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function CreateEventForm({ onCreated }: { onCreated?: () => void }) {
    const organizer = useOrganizerAdapter();
    const router = useRouter();
    const { toast } = useToast();
    const id = useId();
    const [name, setName] = useState("");
    const [startsAt, setStartsAt] = useState(() => toLocalInput(new Date()));
    const [endsAt, setEndsAt] = useState(() => toLocalInput(new Date(Date.now() + 36 * 3600 * 1000)));
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);
    const [created, setCreated] = useState<{ slug: string | null; inviteCode: string | null; name: string } | null>(null);

    async function submit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const next: Record<string, string> = {};
        if (name.trim().length < 3) next.name = "Give the event a name (at least 3 characters).";
        if (!startsAt) next.startsAt = "Pick a start time.";
        if (!endsAt || new Date(endsAt) <= new Date(startsAt)) next.endsAt = "The event has to end after it starts.";
        setErrors(next);
        if (Object.keys(next).length) return;

        setBusy(true);
        try {
            const result = await organizer.createEvent({
                name: name.trim(),
                startsAt: new Date(startsAt).toISOString(),
                endsAt: new Date(endsAt).toISOString(),
            });
            setCreated({ ...result, name: name.trim() });
            toast({ tone: "success", title: "Event created", description: "Share the invite with your attendees." });
            router.refresh();
            onCreated?.();
        } catch (error) {
            toast({ tone: "error", title: "Couldn’t create the event", description: errorMessage(error) ?? undefined });
        } finally {
            setBusy(false);
        }
    }

    if (created) {
        return (
            <div className="space-y-4">
                <p className="text-sm text-muted">
                    <span className="font-semibold text-fg">{created.name}</span> is ready. Share this with attendees so they
                    can join.
                </p>
                {created.inviteCode ? <InviteShare eventName={created.name} inviteCode={created.inviteCode} /> : null}
                {created.slug ? (
                    <Link href={`/events/${created.slug}`} className={buttonVariants({ variant: "secondary", block: true })}>
                        Open event page
                    </Link>
                ) : null}
            </div>
        );
    }

    return (
        <form onSubmit={submit} noValidate className="space-y-4">
            <Field label="Event name" htmlFor={`${id}-name`} error={errors.name} hint="Shown to players and on the big screen.">
                <Input
                    id={`${id}-name`}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="HackUTD 2027"
                    maxLength={80}
                    aria-invalid={errors.name ? true : undefined}
                    aria-describedby={`${id}-name-${errors.name ? "error" : "hint"}`}
                />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Starts" htmlFor={`${id}-start`} error={errors.startsAt}>
                    <Input id={`${id}-start`} type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
                </Field>
                <Field label="Ends" htmlFor={`${id}-end`} error={errors.endsAt}>
                    <Input
                        id={`${id}-end`}
                        type="datetime-local"
                        value={endsAt}
                        onChange={(e) => setEndsAt(e.target.value)}
                        aria-invalid={errors.endsAt ? true : undefined}
                    />
                </Field>
            </div>
            <Button type="submit" block size="lg" loading={busy}>
                Create event
            </Button>
        </form>
    );
}

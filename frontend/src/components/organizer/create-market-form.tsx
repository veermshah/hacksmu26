"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Sparkles, TriangleAlert, X } from "lucide-react";
import { generateMarketDraft } from "@/actions/gemini-actions";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { errorMessage } from "@/components/market/use-trade-adapter";
import { cn } from "@/lib/utils";
import { useOrganizerAdapter } from "./use-organizer-adapter";

const MAX_QUESTION = 160;
const MAX_LABEL = 32;
const MIN_OUTCOMES = 2;
const MAX_OUTCOMES = 8;

const LIQUIDITY = [
    { value: 100, label: "Lively", hint: "Prices swing fast. Good for small events." },
    { value: 300, label: "Balanced", hint: "Recommended for most events." },
    { value: 1000, label: "Steady", hint: "Prices move slowly. Good for big crowds." },
];

function toLocalInput(date: Date) {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export interface EventOption {
    slug: string;
    name: string;
}

export function CreateMarketForm({
    events,
    defaultEventSlug,
    onCreated,
}: {
    events: EventOption[];
    defaultEventSlug?: string;
    onCreated?: () => void;
}) {
    const organizer = useOrganizerAdapter();
    const router = useRouter();
    const { toast } = useToast();
    const id = useId();

    const [eventSlug, setEventSlug] = useState(defaultEventSlug ?? events[0]?.slug ?? "");
    const [idea, setIdea] = useState("");
    const [drafting, setDrafting] = useState(false);
    const [warnings, setWarnings] = useState<string[]>([]);
    const [question, setQuestion] = useState("");
    const [outcomes, setOutcomes] = useState<string[]>(["Yes", "No"]);
    const [closeTime, setCloseTime] = useState(() => toLocalInput(new Date(Date.now() + 6 * 3600 * 1000)));
    const [rules, setRules] = useState("");
    const [source, setSource] = useState("");
    const [liquidity, setLiquidity] = useState(300);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);

    async function draftWithAi() {
        if (!idea.trim()) {
            setErrors((e) => ({ ...e, idea: "Describe the market in a few words first." }));
            return;
        }
        setDrafting(true);
        setErrors((e) => ({ ...e, idea: "" }));
        try {
            const result = await generateMarketDraft(idea);
            if (!result.draft) {
                toast({ tone: "error", title: "AI draft unavailable", description: result.error ?? "Write the market by hand instead." });
                return;
            }
            const d = result.draft;
            setQuestion(d.title.slice(0, MAX_QUESTION));
            setOutcomes(d.outcomes.slice(0, MAX_OUTCOMES).map((o) => o.slice(0, MAX_LABEL)));
            const close = new Date(d.close_time);
            if (!Number.isNaN(close.getTime())) setCloseTime(toLocalInput(close));
            setRules([d.resolution_rules, d.description].filter(Boolean).join("\n\n"));
            setSource(d.resolution_source);
            const notes = [...d.quality_warnings];
            if (d.quality === "reject") notes.unshift("The AI thinks this market can’t be resolved fairly. Rework it before publishing.");
            if (result.usedFallback) notes.unshift("The AI response was incomplete, so this is a basic template. Review every field.");
            setWarnings(notes);
            toast({ tone: "info", title: "Draft ready", description: "Review it, then create the market." });
        } catch (error) {
            toast({ tone: "error", title: "AI draft failed", description: errorMessage(error) ?? undefined });
        } finally {
            setDrafting(false);
        }
    }

    function validate() {
        const next: Record<string, string> = {};
        const q = question.trim();
        if (!eventSlug) next.event = "Pick an event.";
        if (q.length < 8) next.question = "Write the question players will answer.";
        else if (q.length > MAX_QUESTION) next.question = `Keep it under ${MAX_QUESTION} characters.`;
        const labels = outcomes.map((o) => o.trim());
        if (labels.length < MIN_OUTCOMES || labels.some((l) => !l)) next.outcomes = "Every outcome needs a label.";
        else if (new Set(labels.map((l) => l.toLowerCase())).size !== labels.length) next.outcomes = "Outcome labels must be different.";
        if (!closeTime || new Date(closeTime).getTime() <= Date.now()) next.closeTime = "Trading has to close in the future.";
        if (!source.trim()) next.source = "Say where the result will come from, so players can check it.";
        if (rules.trim().length < 10) next.rules = "Explain exactly how the market resolves.";
        setErrors(next);
        return Object.keys(next).length === 0;
    }

    async function submit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!validate()) return;
        setBusy(true);
        try {
            const result = await organizer.createMarket({
                eventSlug,
                question: question.trim(),
                outcomes: outcomes.map((o) => o.trim()),
                closeTime: new Date(closeTime).toISOString(),
                liquidityB: liquidity,
                rules: rules.trim(),
                resolutionSource: source.trim(),
            });
            toast({
                tone: "success",
                title: "Market is live",
                description: question.trim(),
                action: result.slug ? { label: "Open market", href: `/markets/${result.slug}` } : undefined,
            });
            router.refresh();
            onCreated?.();
        } catch (error) {
            toast({ tone: "error", title: "Couldn’t create the market", description: errorMessage(error) ?? undefined });
        } finally {
            setBusy(false);
        }
    }

    const describedBy = (key: string, hasHint = false) =>
        errors[key] ? `${id}-${key}-error` : hasHint ? `${id}-${key}-hint` : undefined;

    return (
        <form onSubmit={submit} noValidate className="space-y-5">
            <div className="rounded-2xl border border-dashed border-line-strong p-4">
                <Field
                    label="Draft with AI"
                    htmlFor={`${id}-idea`}
                    error={errors.idea || null}
                    hint="Describe the market in plain words. You review everything before it goes live."
                >
                    <Textarea
                        id={`${id}-idea`}
                        value={idea}
                        onChange={(e) => setIdea(e.target.value)}
                        placeholder="Will we get more than 300 submissions by Sunday 9am?"
                        maxLength={600}
                        className="min-h-20"
                        aria-describedby={describedBy("idea", true)}
                    />
                </Field>
                <Button type="button" variant="secondary" className="mt-3" onClick={draftWithAi} loading={drafting}>
                    <Sparkles aria-hidden />
                    Draft with AI
                </Button>
                {warnings.length ? (
                    <ul className="mt-3 space-y-1 rounded-xl bg-warn-soft p-3 text-sm text-warn" role="status">
                        {warnings.map((w) => (
                            <li key={w} className="flex gap-2">
                                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                                {w}
                            </li>
                        ))}
                    </ul>
                ) : null}
            </div>

            {events.length > 1 ? (
                <Field label="Event" htmlFor={`${id}-event`} error={errors.event}>
                    <select
                        id={`${id}-event`}
                        value={eventSlug}
                        onChange={(e) => setEventSlug(e.target.value)}
                        className="h-11 w-full rounded-xl border border-line-strong bg-surface-2 px-3 text-base text-fg sm:text-sm"
                    >
                        {events.map((e) => (
                            <option key={e.slug} value={e.slug}>
                                {e.name}
                            </option>
                        ))}
                    </select>
                </Field>
            ) : null}

            <Field
                label="Question"
                htmlFor={`${id}-question`}
                error={errors.question}
                hint={`${question.length}/${MAX_QUESTION}`}
            >
                <Textarea
                    id={`${id}-question`}
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    maxLength={MAX_QUESTION}
                    placeholder="Will submissions pass 300 by Sunday 9:00 AM?"
                    className="min-h-20"
                    aria-invalid={errors.question ? true : undefined}
                    aria-describedby={describedBy("question", true)}
                />
            </Field>

            <fieldset aria-describedby={errors.outcomes ? `${id}-outcomes-error` : undefined}>
                <legend className="mb-1.5 text-sm font-medium">Outcomes</legend>
                <ul className="space-y-2">
                    {outcomes.map((label, i) => (
                        <li key={i} className="flex gap-2">
                            <Input
                                aria-label={`Outcome ${i + 1}`}
                                value={label}
                                maxLength={MAX_LABEL}
                                onChange={(e) => setOutcomes((all) => all.map((o, j) => (j === i ? e.target.value : o)))}
                            />
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                disabled={outcomes.length <= MIN_OUTCOMES}
                                onClick={() => setOutcomes((all) => all.filter((_, j) => j !== i))}
                                aria-label={`Remove outcome ${i + 1}`}
                            >
                                <X aria-hidden />
                            </Button>
                        </li>
                    ))}
                </ul>
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="mt-2"
                    disabled={outcomes.length >= MAX_OUTCOMES}
                    onClick={() => setOutcomes((all) => [...all, ""])}
                >
                    <Plus aria-hidden />
                    Add outcome
                </Button>
                {errors.outcomes ? (
                    <p id={`${id}-outcomes-error`} role="alert" className="mt-1 text-sm text-no">
                        {errors.outcomes}
                    </p>
                ) : null}
            </fieldset>

            <Field label="Trading closes" htmlFor={`${id}-close`} error={errors.closeTime} hint="Close before the answer is known.">
                <Input
                    id={`${id}-close`}
                    type="datetime-local"
                    value={closeTime}
                    onChange={(e) => setCloseTime(e.target.value)}
                    aria-invalid={errors.closeTime ? true : undefined}
                    aria-describedby={describedBy("close", true)}
                />
            </Field>

            <Field label="Resolution source" htmlFor={`${id}-source`} error={errors.source} hint="A link or a public place players can check.">
                <Input
                    id={`${id}-source`}
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                    placeholder="https://devpost.com/... submissions page"
                    aria-invalid={errors.source ? true : undefined}
                    aria-describedby={describedBy("source", true)}
                />
            </Field>

            <Field label="Rules" htmlFor={`${id}-rules`} error={errors.rules}>
                <Textarea
                    id={`${id}-rules`}
                    value={rules}
                    onChange={(e) => setRules(e.target.value)}
                    placeholder="Resolves Yes if the submissions page shows more than 300 projects at 9:00 AM Sunday. Otherwise No."
                    aria-invalid={errors.rules ? true : undefined}
                    aria-describedby={describedBy("rules")}
                />
            </Field>

            <fieldset>
                <legend className="mb-1.5 text-sm font-medium">Price sensitivity</legend>
                <div className="grid gap-2 sm:grid-cols-3">
                    {LIQUIDITY.map((option) => (
                        <label
                            key={option.value}
                            className={cn(
                                "cursor-pointer rounded-xl border p-3 text-sm transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--ring)]",
                                liquidity === option.value ? "border-accent-ink bg-accent-soft" : "border-line hover:border-line-strong",
                            )}
                        >
                            <input
                                type="radio"
                                name={`${id}-liquidity`}
                                value={option.value}
                                checked={liquidity === option.value}
                                onChange={() => setLiquidity(option.value)}
                                className="sr-only"
                            />
                            <span className="block font-semibold">{option.label}</span>
                            <span className="mt-0.5 block text-xs text-muted">{option.hint}</span>
                        </label>
                    ))}
                </div>
            </fieldset>

            <Button type="submit" block size="lg" loading={busy}>
                Create market
            </Button>
        </form>
    );
}

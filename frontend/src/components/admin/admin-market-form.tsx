"use client";

import { useEffect, useState, useTransition } from "react";
import { Sparkles, ShieldAlert, ShieldCheck } from "lucide-react";
import {
    attachOnchainMarketAction,
    createMarketAction,
} from "@/actions/admin-actions";
import { generateMarketDraft } from "@/actions/gemini-actions";
import { FAIRNESS_ATTESTATION_TEXT } from "@/components/admin/fairness-attestation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
    fromDatetimeLocalValue,
    toDatetimeLocalValue,
    validateMarketDraft,
} from "@/lib/market-draft";
import type {
    MarketDraft,
    MarketDraftQuality,
    MarketDraftValidationIssue,
} from "@/types/ai-market";
import type { AppUser } from "@/types/domain";
import { useHackOddsIdl } from "../../../hooks/useHackOddsIdl";
import { useMarket } from "../../../hooks/useMarket";
import { deriveMarketPda } from "../../../lib/solana/pdas";
import { fetchMarketDetailsFromChain } from "../../../lib/solana/program";

type EditableDraft = {
    title: string;
    description: string;
    market_type: "binary" | "multi";
    outcomesText: string;
    close_time: string;
    resolution_source: string;
    resolution_rules: string;
    suggested_resolver: string;
    ai_reasoning: string;
    quality: MarketDraftQuality;
    quality_warnings: string[];
};

type PendingOnchainInitMarket = {
    id: string;
    slug: string;
    title: string;
    marketType: string;
    closeTime: string;
    outcomes: string[];
};

const PENDING_ONCHAIN_STORAGE_KEY = "hackodds:pending-onchain-init";

const EMPTY_DRAFT: EditableDraft = {
    title: "",
    description: "",
    market_type: "binary",
    outcomesText: "Yes, No",
    close_time: "",
    resolution_source: "",
    resolution_rules: "",
    suggested_resolver: "",
    ai_reasoning: "",
    quality: "warn",
    quality_warnings: [],
};

function isDuplicateTransactionError(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error);
    const normalized = message.toLowerCase();
    return (
        normalized.includes("already been processed") ||
        normalized.includes("already processed")
    );
}

function isInitializeMarketAlreadyInUseError(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error);
    const normalized = message.toLowerCase();
    const hasAlreadyInUse = normalized.includes("already in use");
    const hasInitializeMarketLog = normalized.includes("instruction: initializemarket");
    const hasAllocateAccountLog = normalized.includes("allocate: account");

    return hasAlreadyInUse && (hasInitializeMarketLog || hasAllocateAccountLog);
}

function isAccountAlreadyInUseError(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error);
    const normalized = message.toLowerCase();
    return (
        normalized.includes("already in use") ||
        normalized.includes("account already exists") ||
        normalized.includes("account in use")
    );
}

function parsePendingOnchainInit(
    value: string,
): PendingOnchainInitMarket | null {
    try {
        const parsed = JSON.parse(value) as Record<string, unknown> | null;
        if (!parsed || typeof parsed !== "object") {
            return null;
        }

        const outcomes = Array.isArray(parsed.outcomes)
            ? parsed.outcomes.filter(
                  (item): item is string => typeof item === "string",
              )
            : null;

        if (!outcomes) {
            return null;
        }

        if (
            typeof parsed.id !== "string" ||
            typeof parsed.slug !== "string" ||
            typeof parsed.title !== "string" ||
            typeof parsed.marketType !== "string" ||
            typeof parsed.closeTime !== "string"
        ) {
            return null;
        }

        return {
            id: parsed.id,
            slug: parsed.slug,
            title: parsed.title,
            marketType: parsed.marketType,
            closeTime: parsed.closeTime,
            outcomes,
        };
    } catch {
        return null;
    }
}

function extractErrorDetails(error: unknown): string {
    if (error instanceof Error) {
        const parts = [error.message];
        const withCause = error as Error & { cause?: unknown };
        const causeMessage =
            withCause.cause instanceof Error
                ? withCause.cause.message
                : typeof withCause.cause === "string"
                  ? withCause.cause
                  : null;
        if (causeMessage) {
            parts.push(`cause: ${causeMessage}`);
        }
        return parts.filter(Boolean).join(" | ");
    }

    if (typeof error === "string") {
        return error;
    }

    if (error && typeof error === "object") {
        const record = error as Record<string, unknown>;
        const message = typeof record.message === "string" ? record.message : null;
        const name = typeof record.name === "string" ? record.name : null;
        const code =
            typeof record.code === "string" || typeof record.code === "number"
                ? String(record.code)
                : null;
        const logs = Array.isArray(record.logs)
            ? (record.logs as unknown[])
                  .slice(-5)
                  .map((entry) => String(entry))
                  .join(" | ")
            : null;

        const json = (() => {
            try {
                return JSON.stringify(record);
            } catch {
                return null;
            }
        })();

        return [name, code ? `code: ${code}` : null, message, logs ? `logs: ${logs}` : null]
            .filter(Boolean)
            .join(" | ");
    }

    return String(error);
}

function toEditableDraft(draft: MarketDraft): EditableDraft {
    return {
        title: draft.title,
        description: draft.description,
        market_type: draft.market_type,
        outcomesText: draft.outcomes.join(", "),
        close_time: toDatetimeLocalValue(draft.close_time),
        resolution_source: draft.resolution_source,
        resolution_rules: draft.resolution_rules,
        suggested_resolver: draft.suggested_resolver,
        ai_reasoning: draft.ai_reasoning,
        quality: draft.quality,
        quality_warnings: draft.quality_warnings,
    };
}

function toMarketDraft(form: EditableDraft): MarketDraft {
    const outcomes =
        form.market_type === "binary"
            ? ["Yes", "No"]
            : form.outcomesText
                  .split(",")
                  .map((item) => item.trim())
                  .filter(Boolean);

    return {
        title: form.title.trim(),
        description: form.description.trim(),
        market_type: form.market_type,
        outcomes,
        close_time: fromDatetimeLocalValue(form.close_time),
        resolution_source: form.resolution_source.trim(),
        resolution_rules: form.resolution_rules.trim(),
        suggested_resolver: form.suggested_resolver.trim(),
        ai_reasoning: form.ai_reasoning.trim(),
        quality: form.quality,
        quality_warnings: form.quality_warnings,
    };
}

function qualityBadgeClass(quality: MarketDraftQuality): string {
    if (quality === "good") {
        return "border-emerald-500/30 bg-emerald-500/10 text-emerald-200";
    }

    if (quality === "reject") {
        return "border-rose-500/30 bg-rose-500/10 text-rose-200";
    }

    return "border-amber-500/30 bg-amber-500/10 text-amber-100";
}

function IssueList({
    issues,
}: {
    issues: MarketDraftValidationIssue[];
}) {
    if (!issues.length) {
        return (
            <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/10 p-4 text-sm text-emerald-100">
                <div className="flex items-center gap-2 font-medium">
                    <ShieldCheck className="h-4 w-4" />
                    Draft looks ready for human review and save.
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-2">
            {issues.map((issue, index) => (
                <div
                    key={`${issue.field}-${index}`}
                    className={`rounded-2xl border p-3 text-sm ${
                        issue.severity === "error"
                            ? "border-rose-500/30 bg-rose-500/10 text-rose-100"
                            : "border-amber-500/30 bg-amber-500/10 text-amber-50"
                    }`}
                >
                    <div className="flex items-center gap-2 font-medium">
                        <ShieldAlert className="h-4 w-4" />
                        {issue.severity === "error" ? "Needs fixing" : "Review note"}
                    </div>
                    <p className="mt-1">{issue.message}</p>
                </div>
            ))}
        </div>
    );
}

export function AdminMarketForm({
    users,
    currentUserId,
}: {
    users: AppUser[];
    currentUserId: string;
}) {
    const [aiPrompt, setAiPrompt] = useState("");
    const [draft, setDraft] = useState<EditableDraft>(EMPTY_DRAFT);
    const [message, setMessage] = useState<string | null>(null);
    const [statusMessage, setStatusMessage] = useState<string | null>(null);
    const [onchainMessage, setOnchainMessage] = useState<string | null>(null);
    const [onchainErrorDetail, setOnchainErrorDetail] = useState<string | null>(null);
    const [pendingOnchainInit, setPendingOnchainInit] =
        useState<PendingOnchainInitMarket | null>(null);
    const [usedFallback, setUsedFallback] = useState(false);
    const [resolverUserId, setResolverUserId] = useState("");
    const [creatorAttested, setCreatorAttested] = useState(false);
    const [isGenerating, startGenerate] = useTransition();
    const [isSaving, startSave] = useTransition();
    const [isRetryingOnchainInit, startRetryOnchainInit] = useTransition();
    const { idl } = useHackOddsIdl();
    const {
        initializeMarket,
        initializeOutcomes,
        walletConnected,
        canWriteToChain,
        error: onchainError,
        clearError,
    } = useMarket(idl);

    const review = validateMarketDraft(toMarketDraft(draft));
    const showOnchainHookError = Boolean(
        onchainError &&
            !onchainErrorDetail &&
            (!onchainMessage || !onchainMessage.includes(onchainError)),
    );

    useEffect(() => {
        if (pendingOnchainInit) {
            return;
        }

        try {
            const stored = localStorage.getItem(PENDING_ONCHAIN_STORAGE_KEY);
            if (!stored) {
                return;
            }

            const parsed = parsePendingOnchainInit(stored);
            if (!parsed) {
                return;
            }

            setPendingOnchainInit(parsed);
            setOnchainMessage(
                "On-chain setup is pending from a previous session. Connect wallet and click Initialize on-chain now to finish setup.",
            );
        } catch {
            // Ignore localStorage issues in restricted environments.
        }
    }, [pendingOnchainInit]);

    useEffect(() => {
        try {
            if (pendingOnchainInit) {
                localStorage.setItem(
                    PENDING_ONCHAIN_STORAGE_KEY,
                    JSON.stringify(pendingOnchainInit),
                );
                return;
            }

            localStorage.removeItem(PENDING_ONCHAIN_STORAGE_KEY);
        } catch {
            // Ignore localStorage issues in restricted environments.
        }
    }, [pendingOnchainInit]);

    const updateDraft = <K extends keyof EditableDraft>(
        key: K,
        value: EditableDraft[K],
    ) => {
        setDraft((current) => ({ ...current, [key]: value }));
    };

    const initializeSavedMarketOnchain = async (
        savedMarket: PendingOnchainInitMarket,
    ): Promise<string> => {
        const closeTimeSeconds = Math.floor(
            new Date(savedMarket.closeTime).getTime() / 1000,
        );

        let marketDetails = await fetchMarketDetailsFromChain(
            savedMarket.slug,
            idl,
        );

        if (!marketDetails?.market) {
            setOnchainMessage("initializeMarket step: creating market PDA...");
            try {
                await initializeMarket({
                    marketSlug: savedMarket.slug,
                    question: savedMarket.title,
                    marketType: savedMarket.marketType,
                    closeTime: closeTimeSeconds,
                    outcomeCount: savedMarket.outcomes.length,
                });
            } catch (error) {
                if (
                    !isDuplicateTransactionError(error) &&
                    !isInitializeMarketAlreadyInUseError(error) &&
                    !isAccountAlreadyInUseError(error)
                ) {
                    throw new Error(
                        `initializeMarket step failed: ${extractErrorDetails(error)}`,
                    );
                }
            }

            for (let attempt = 0; !marketDetails?.market && attempt < 6; attempt += 1) {
                await new Promise((resolve) => setTimeout(resolve, 450));
                marketDetails = await fetchMarketDetailsFromChain(
                    savedMarket.slug,
                    idl,
                );
            }

            if (!marketDetails?.market) {
                throw new Error(
                    "initializeMarket step failed: market PDA not found after confirmation.",
                );
            }
        } else {
            setOnchainMessage("initializeMarket step: market PDA already exists. Skipping.");
        }

        const existingOutcomeIndexes = new Set(
            marketDetails?.outcomes.map((outcome) => outcome.outcomeIndex) ?? [],
        );

        for (const [index, label] of savedMarket.outcomes.entries()) {
            if (existingOutcomeIndexes.has(index)) {
                continue;
            }

            setOnchainMessage(
                `initializeOutcomes step: outcome ${index} (${label})`,
            );
            try {
                await initializeOutcomes({
                    marketSlug: savedMarket.slug,
                    outcomeIndex: index,
                    label,
                });
                existingOutcomeIndexes.add(index);
            } catch (error) {
                if (
                    isDuplicateTransactionError(error) ||
                    isAccountAlreadyInUseError(error)
                ) {
                    existingOutcomeIndexes.add(index);
                    continue;
                }

                throw new Error(
                    `initializeOutcomes step failed for outcome ${index} (${label}): ${extractErrorDetails(error)}`,
                );
            }
        }

        setOnchainMessage("initializeOutcomes step: verifying outcomes...");
        const detailsAfterInit = await fetchMarketDetailsFromChain(
            savedMarket.slug,
            idl,
        );
        const initializedCount = detailsAfterInit?.outcomes.length ?? 0;
        if (initializedCount < savedMarket.outcomes.length) {
            throw new Error(
                `initializeOutcomes step failed: Only ${initializedCount}/${savedMarket.outcomes.length} outcomes initialized on-chain.`,
            );
        }

        setOnchainMessage("link step: linking on-chain market id...");
        const [marketPda] = await deriveMarketPda(savedMarket.slug);
        const linked = await attachOnchainMarketAction({
            marketId: savedMarket.id,
            onchainMarketId: marketPda.toBase58(),
        });

        if (!linked.ok) {
            throw new Error(`link step failed: ${linked.message}`);
        }

        return "On-chain market initialized and linked successfully.";
    };

    const handleRetryOnchainInit = () => {
        if (!pendingOnchainInit) {
            return;
        }

        setOnchainMessage(null);
        setOnchainErrorDetail(null);
        clearError();
        startRetryOnchainInit(async () => {
            if (!walletConnected || !canWriteToChain) {
                setOnchainMessage(
                    "Connect wallet with write access, then click Initialize on-chain now.",
                );
                return;
            }

            try {
                const successMessage = await initializeSavedMarketOnchain(
                    pendingOnchainInit,
                );
                setOnchainMessage(successMessage);
                setOnchainErrorDetail(null);
                setPendingOnchainInit(null);
            } catch (error) {
                setOnchainMessage(
                    "On-chain initialization paused. Fix the error and retry.",
                );
                setOnchainErrorDetail(extractErrorDetails(error));
            }
        });
    };

    const handleGenerate = () => {
        setMessage(null);
        setStatusMessage(null);

        startGenerate(async () => {
            const result = await generateMarketDraft(aiPrompt);

            if (result.error) {
                setMessage(result.error);
                return;
            }

            if (!result.draft) {
                setMessage("No draft came back from Gemini.");
                return;
            }

            setDraft(toEditableDraft(result.draft));
            setUsedFallback(result.usedFallback);
            setStatusMessage(
                result.usedFallback
                    ? "Gemini returned a malformed payload, so we loaded a safe fallback draft for review."
                    : "Draft generated. Review every field before saving.",
            );
        });
    };

    const handleSubmit = () => {
        setMessage(null);
        setOnchainMessage(null);
        setOnchainErrorDetail(null);
        clearError();

        startSave(async () => {
            const payload = toMarketDraft(draft);
            const formData = new FormData();
            formData.set("title", payload.title);
            formData.set("description", payload.description);
            formData.set("marketType", payload.market_type);
            formData.set("closeTime", payload.close_time);
            formData.set("outcomes", payload.outcomes.join(", "));
            formData.set("resolutionSource", payload.resolution_source);
            formData.set("resolutionRules", payload.resolution_rules);
            formData.set("suggestedResolver", payload.suggested_resolver);
            formData.set("aiReasoning", payload.ai_reasoning);
            formData.set("aiQuality", payload.quality);
            formData.set("aiWarnings", payload.quality_warnings.join("\n"));
            formData.set("resolverUserId", resolverUserId);
            formData.set(
                "creatorAttestationAccepted",
                creatorAttested ? "true" : "false",
            );

            const result = await createMarketAction(formData);
            setMessage(result.message);

            if (!result.ok || !result.market) {
                return;
            }

            const savedMarket: PendingOnchainInitMarket = {
                id: result.market.id,
                slug: result.market.slug,
                title: result.market.title,
                marketType: result.market.marketType,
                closeTime: result.market.closeTime,
                outcomes: result.market.outcomes,
            };
            setPendingOnchainInit(savedMarket);

            if (!walletConnected || !canWriteToChain) {
                setOnchainMessage(
                    "Market saved. Connect wallet and click Initialize on-chain now to finish setup.",
                );
                return;
            }

            try {
                const successMessage = await initializeSavedMarketOnchain(
                    savedMarket,
                );
                setOnchainMessage(successMessage);
                setOnchainErrorDetail(null);
                setPendingOnchainInit(null);
            } catch (error) {
                setOnchainMessage(
                    "Market saved. On-chain initialization paused. Click Initialize on-chain now to retry.",
                );
                setOnchainErrorDetail(extractErrorDetails(error));
            }
        });
    };

    return (
        <div className="space-y-5">
            <Card className="border-cyan-500/20 bg-[linear-gradient(135deg,rgba(8,145,178,0.18),rgba(15,23,42,0.92))]">
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <CardTitle className="flex items-center gap-2">
                            <Sparkles className="h-5 w-5 text-cyan-300" />
                            Draft a market from plain English
                        </CardTitle>
                        <CardDescription className="mt-2 max-w-2xl">
                            Example: Create a market for whether judging ends before 5 PM tomorrow.
                        </CardDescription>
                    </div>
                    <Badge className="border-cyan-400/30 bg-cyan-500/10 text-cyan-100">
                        Draft only
                    </Badge>
                </div>

                <div className="mt-4 space-y-3">
                    <Textarea
                        value={aiPrompt}
                        onChange={(event) => setAiPrompt(event.target.value)}
                        placeholder="Describe the market idea in natural language..."
                        className="min-h-28 border-cyan-950/60 bg-slate-950/70"
                    />
                    <div className="flex flex-wrap items-center gap-3">
                        <Button
                            type="button"
                            onClick={handleGenerate}
                            disabled={isGenerating || !aiPrompt.trim()}
                        >
                            {isGenerating ? "Generating draft..." : "Generate AI draft"}
                        </Button>
                        <p className="text-sm text-slate-400">
                            The AI suggests a draft only. Nothing publishes automatically.
                        </p>
                    </div>
                </div>
            </Card>

            {statusMessage ? (
                <div className="rounded-2xl border border-cyan-500/20 bg-cyan-500/10 p-4 text-sm text-cyan-50">
                    {statusMessage}
                </div>
            ) : null}

            <div className="grid gap-5 lg:grid-cols-[1.4fr_0.9fr]">
                <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
                    <div className="flex items-center justify-between gap-3">
                        <div>
                            <h2 className="text-lg font-semibold">Review and edit draft</h2>
                            <p className="mt-1 text-sm text-slate-400">
                                Every field stays editable before the final create action.
                            </p>
                        </div>
                        <Badge className={qualityBadgeClass(draft.quality)}>
                            {draft.quality === "good"
                                ? "AI quality: good"
                                : draft.quality === "reject"
                                  ? "AI quality: reject"
                                  : "AI quality: review"}
                        </Badge>
                    </div>

                    <div>
                        <label
                            className="mb-1 block text-xs text-slate-400"
                            htmlFor="title"
                        >
                            Market title
                        </label>
                        <Input
                            id="title"
                            value={draft.title}
                            onChange={(event) =>
                                updateDraft("title", event.target.value)
                            }
                            required
                        />
                    </div>

                    <div>
                        <label
                            className="mb-1 block text-xs text-slate-400"
                            htmlFor="description"
                        >
                            Description
                        </label>
                        <Textarea
                            id="description"
                            value={draft.description}
                            onChange={(event) =>
                                updateDraft("description", event.target.value)
                            }
                            required
                        />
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
                                value={draft.market_type}
                                onChange={(event) => {
                                    const nextType = event.target.value as
                                        | "binary"
                                        | "multi";
                                    updateDraft("market_type", nextType);
                                    if (nextType === "binary") {
                                        updateDraft("outcomesText", "Yes, No");
                                    }
                                }}
                            >
                                <option value="binary">Binary (Yes / No)</option>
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
                                type="datetime-local"
                                value={draft.close_time}
                                onChange={(event) =>
                                    updateDraft("close_time", event.target.value)
                                }
                                required
                            />
                        </div>
                    </div>

                    <div>
                        <label
                            className="mb-1 block text-xs text-slate-400"
                            htmlFor="resolverUserId"
                        >
                            Assigned resolver
                        </label>
                        <Select
                            id="resolverUserId"
                            value={resolverUserId}
                            onChange={(event) =>
                                setResolverUserId(event.target.value)
                            }
                            required
                        >
                            <option value="">Select a resolver</option>
                            {users
                                .filter((user) => user.id !== currentUserId)
                                .map((user) => (
                                    <option key={user.id} value={user.id}>
                                        {user.username}
                                    </option>
                                ))}
                        </Select>
                        <p className="mt-1 text-xs text-slate-500">
                            The creator cannot be the resolver. The market will not go live until both parties attest.
                        </p>
                    </div>

                    <div>
                        <label
                            className="mb-1 block text-xs text-slate-400"
                            htmlFor="outcomes"
                        >
                            Outcomes
                        </label>
                        <Input
                            id="outcomes"
                            value={draft.outcomesText}
                            onChange={(event) =>
                                updateDraft("outcomesText", event.target.value)
                            }
                            placeholder={
                                draft.market_type === "binary"
                                    ? "Yes, No"
                                    : "Choice A, Choice B, Choice C"
                            }
                            disabled={draft.market_type === "binary"}
                            required
                        />
                        <p className="mt-1 text-xs text-slate-500">
                            {draft.market_type === "binary"
                                ? "Binary markets always use Yes and No."
                                : "Separate outcomes with commas."}
                        </p>
                    </div>

                    <div>
                        <label
                            className="mb-1 block text-xs text-slate-400"
                            htmlFor="resolutionSource"
                        >
                            Resolution source
                        </label>
                        <Input
                            id="resolutionSource"
                            value={draft.resolution_source}
                            onChange={(event) =>
                                updateDraft(
                                    "resolution_source",
                                    event.target.value,
                                )
                            }
                            required
                        />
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
                            value={draft.resolution_rules}
                            onChange={(event) =>
                                updateDraft(
                                    "resolution_rules",
                                    event.target.value,
                                )
                            }
                            required
                        />
                    </div>

                    <div>
                        <label
                            className="mb-1 block text-xs text-slate-400"
                            htmlFor="suggestedResolver"
                        >
                            Suggested resolver
                        </label>
                        <Input
                            id="suggestedResolver"
                            value={draft.suggested_resolver}
                            onChange={(event) =>
                                updateDraft(
                                    "suggested_resolver",
                                    event.target.value,
                                )
                            }
                            placeholder="Hackathon organizer or event moderator"
                        />
                        <p className="mt-1 text-xs text-slate-500">
                            Advisory only for now. This is reviewed but not auto-assigned.
                        </p>
                    </div>

                    <div className="rounded-2xl border border-cyan-500/20 bg-cyan-500/10 p-4">
                        <p className="text-sm font-semibold text-cyan-100">
                            Creator fairness attestation
                        </p>
                        <p className="mt-2 text-sm leading-6 text-slate-200">
                            {FAIRNESS_ATTESTATION_TEXT}
                        </p>
                        <label className="mt-4 flex items-start gap-3 text-sm text-slate-200">
                            <input
                                type="checkbox"
                                checked={creatorAttested}
                                onChange={(event) =>
                                    setCreatorAttested(event.target.checked)
                                }
                                className="mt-1 h-4 w-4 rounded border-slate-600 bg-slate-950 text-cyan-400"
                            />
                            <span>
                                I understand that I cannot resolve this market myself, and that it will remain pending until the assigned resolver also accepts.
                            </span>
                        </label>
                    </div>

                    <Button
                        type="button"
                        className="w-full"
                        disabled={
                            isSaving ||
                            !review.canSave ||
                            !resolverUserId ||
                            !creatorAttested
                        }
                        onClick={handleSubmit}
                    >
                        {isSaving ? "Saving..." : "Create market"}
                    </Button>
                    {message ? (
                        <p className="text-sm text-slate-300">{message}</p>
                    ) : null}
                    {onchainMessage ? (
                        <p className="text-sm text-cyan-200">{onchainMessage}</p>
                    ) : null}
                    {pendingOnchainInit ? (
                        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3">
                            <p className="text-sm text-amber-100">
                                On-chain setup is pending for market slug: {pendingOnchainInit.slug}
                            </p>
                            <Button
                                type="button"
                                variant="outline"
                                className="mt-3"
                                onClick={handleRetryOnchainInit}
                                disabled={isSaving || isRetryingOnchainInit}
                            >
                                {isRetryingOnchainInit
                                    ? "Initializing on-chain..."
                                    : "Initialize on-chain now"}
                            </Button>
                        </div>
                    ) : null}
                    {onchainErrorDetail ? (
                        <p className="text-sm text-rose-200">
                            {onchainErrorDetail}
                        </p>
                    ) : null}
                    {showOnchainHookError ? (
                        <p className="text-sm text-amber-200">{onchainError}</p>
                    ) : null}
                </div>

                <div className="space-y-4">
                    <Card>
                        <CardTitle>Validation</CardTitle>
                        <CardDescription className="mt-1">
                            We block clearly unsafe drafts and surface softer warnings before save.
                        </CardDescription>
                        <div className="mt-4">
                            <IssueList issues={review.issues} />
                        </div>
                    </Card>

                    <Card>
                        <div className="flex items-center justify-between gap-3">
                            <CardTitle>Why this draft?</CardTitle>
                            {usedFallback ? (
                                <Badge className="border-amber-500/30 bg-amber-500/10 text-amber-100">
                                    Fallback used
                                </Badge>
                            ) : null}
                        </div>
                        <CardDescription className="mt-1">
                            Helpful AI reasoning for the current draft.
                        </CardDescription>
                        <p className="mt-4 text-sm leading-6 text-slate-300">
                            {draft.ai_reasoning ||
                                "Generate with AI to see why the model chose a structure, source, and close time."}
                        </p>
                    </Card>
                </div>
            </div>
        </div>
    );
}

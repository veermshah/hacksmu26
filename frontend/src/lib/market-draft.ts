import { z } from "zod";
import type {
    MarketDraft,
    MarketDraftQuality,
    MarketDraftValidation,
    MarketDraftValidationIssue,
} from "@/types/ai-market";

const MAX_TITLE_LENGTH = 90;
const MAX_DESCRIPTION_LENGTH = 280;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const SUBJECTIVE_PATTERN =
    /\b(best|worst|good|bad|better|favorite|coolest|funniest|most impressive|successful|awesome|tasty|delicious)\b/i;
const PLACEHOLDER_PATTERN = /\b(tbd|unknown|n\/a|none|placeholder)\b/i;
const CREATOR_RESOLVER_PATTERN =
    /\b(creator|author|myself|me|our team|my team|question asker)\b/i;

const draftSchema = z.object({
    title: z.string().trim().min(1).max(MAX_TITLE_LENGTH),
    description: z.string().trim().min(1).max(MAX_DESCRIPTION_LENGTH),
    market_type: z.enum(["binary", "multi"]),
    outcomes: z.array(z.string().trim().min(1)).min(2).max(6),
    close_time: z.string().trim().min(1),
    resolution_source: z.string().trim().min(1),
    resolution_rules: z.string().trim().min(1),
    suggested_resolver: z.string().trim().default(""),
    ai_reasoning: z.string().trim().default(""),
    quality: z.enum(["good", "warn", "reject"]).default("warn"),
    quality_warnings: z.array(z.string().trim()).default([]),
});

function sentenceCase(value: string): string {
    if (!value) return value;
    return value.charAt(0).toUpperCase() + value.slice(1);
}

function compactWhitespace(value: string): string {
    return value.replace(/\s+/g, " ").trim();
}

function normalizeOutcomes(values: string[]): string[] {
    const seen = new Set<string>();
    const normalized: string[] = [];

    for (const value of values) {
        const trimmed = compactWhitespace(value);
        if (!trimmed) continue;

        const key = trimmed.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        normalized.push(trimmed);
    }

    return normalized;
}

function safeString(value: unknown, fallback = ""): string {
    return typeof value === "string" ? compactWhitespace(value) : fallback;
}

function safeStringArray(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    return normalizeOutcomes(
        value.filter((item): item is string => typeof item === "string"),
    );
}

function addIssue(
    issues: MarketDraftValidationIssue[],
    severity: MarketDraftValidationIssue["severity"],
    field: MarketDraftValidationIssue["field"],
    message: string,
) {
    issues.push({ severity, field, message });
}

export function defaultDraftCloseTime(now = new Date()): string {
    return new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
}

export function toDatetimeLocalValue(value: string): string {
    if (!value) return "";
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return "";

    const offsetMs = parsed.getTimezoneOffset() * 60 * 1000;
    return new Date(parsed.getTime() - offsetMs).toISOString().slice(0, 16);
}

export function fromDatetimeLocalValue(value: string): string {
    if (!value) return "";
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString();
}

export function coerceMarketDraft(raw: unknown): MarketDraft {
    if (!raw || typeof raw !== "object") {
        throw new Error("Gemini returned a non-object response.");
    }

    const record = raw as Record<string, unknown>;
    const marketType =
        record.market_type === "binary" || record.market_type === "multi"
            ? record.market_type
            : "binary";
    const candidate = {
        title: safeString(record.title),
        description: safeString(record.description),
        market_type: marketType,
        outcomes:
            safeStringArray(record.outcomes).length > 0
                ? safeStringArray(record.outcomes)
                : marketType === "binary"
                  ? ["Yes", "No"]
                  : [],
        close_time:
            safeString(record.close_time) || defaultDraftCloseTime(new Date()),
        resolution_source: safeString(record.resolution_source),
        resolution_rules: safeString(record.resolution_rules),
        suggested_resolver: safeString(record.suggested_resolver),
        ai_reasoning: safeString(record.ai_reasoning),
        quality:
            record.quality === "good" ||
            record.quality === "warn" ||
            record.quality === "reject"
                ? (record.quality as MarketDraftQuality)
                : "warn",
        quality_warnings: safeStringArray(record.quality_warnings),
    };

    return draftSchema.parse(candidate);
}

export function buildFallbackDraft(
    userInput: string,
    reason: string,
    now = new Date(),
): MarketDraft {
    const stripped = compactWhitespace(
        userInput
            .replace(/^create a market for\s+/i, "")
            .replace(/^create market for\s+/i, "")
            .replace(/^whether\s+/i, ""),
    );
    const bareTitle = stripped.replace(/[?!.]+$/g, "");
    const title =
        bareTitle.length > 0
            ? sentenceCase(
                  /^(will|which|can|does|is|are)\b/i.test(bareTitle)
                      ? `${bareTitle}?`
                      : `Will ${bareTitle}?`,
              )
            : "Will this hackathon event happen as described?";

    return {
        title: title.slice(0, MAX_TITLE_LENGTH),
        description:
            "Generated a conservative fallback draft because the AI response was malformed. Review and refine each field before saving.",
        market_type: "binary",
        outcomes: ["Yes", "No"],
        close_time: defaultDraftCloseTime(now),
        resolution_source: "Official event schedule, stream, or organizer announcement",
        resolution_rules:
            "Resolves YES if the described event happens according to the stated source of truth. Resolves NO otherwise.",
        suggested_resolver: "Hackathon organizer or event moderator",
        ai_reasoning:
            "A binary structure is the safest fallback when the AI response cannot be trusted. The source and rules are intentionally conservative so a human can finish the draft cleanly.",
        quality: "warn",
        quality_warnings: [
            `AI output could not be fully parsed: ${reason}`,
            "This fallback draft needs human review before it is safe to save.",
        ],
    };
}

export function validateMarketDraft(draft: MarketDraft): MarketDraftValidation {
    const issues: MarketDraftValidationIssue[] = [];
    const outcomes = normalizeOutcomes(draft.outcomes);
    const now = Date.now();
    const closeTimeMs = Date.parse(draft.close_time);
    const combinedText = `${draft.title} ${draft.description} ${draft.resolution_rules}`;

    if (draft.quality === "reject") {
        for (const warning of draft.quality_warnings) {
            addIssue(issues, "error", "general", warning);
        }
    } else {
        for (const warning of draft.quality_warnings) {
            addIssue(issues, "warning", "general", warning);
        }
    }

    if (draft.title.length > 70) {
        addIssue(
            issues,
            "warning",
            "title",
            "Shorter titles usually read better on market cards and tables.",
        );
    }

    if (draft.description.length < 24) {
        addIssue(
            issues,
            "warning",
            "description",
            "Add a little more context so traders know exactly what the market means.",
        );
    }

    if (SUBJECTIVE_PATTERN.test(combinedText)) {
        addIssue(
            issues,
            "error",
            "title",
            "This market reads as subjective and may not be objectively resolvable.",
        );
    }

    if (draft.market_type === "binary" && outcomes.length !== 2) {
        addIssue(
            issues,
            "error",
            "outcomes",
            "Binary markets must have exactly two outcomes.",
        );
    }

    if (draft.market_type === "multi" && outcomes.length < 3) {
        addIssue(
            issues,
            "error",
            "outcomes",
            "Multi-outcome markets need at least three mutually exclusive outcomes.",
        );
    }

    if (
        draft.market_type === "binary" &&
        outcomes.length === 2 &&
        outcomes.join("|").toLowerCase() !== "yes|no"
    ) {
        addIssue(
            issues,
            "warning",
            "outcomes",
            "Binary markets are usually clearest with Yes and No outcomes.",
        );
    }

    if (outcomes.length !== draft.outcomes.length) {
        addIssue(
            issues,
            "warning",
            "outcomes",
            "Duplicate or empty outcomes were detected. Clean them up before saving.",
        );
    }

    if (Number.isNaN(closeTimeMs)) {
        addIssue(
            issues,
            "error",
            "close_time",
            "Close time must be a valid date and time.",
        );
    } else {
        if (closeTimeMs <= now) {
            addIssue(
                issues,
                "error",
                "close_time",
                "Close time must be in the future.",
            );
        }

        if (closeTimeMs - now > THIRTY_DAYS_MS) {
            addIssue(
                issues,
                "warning",
                "close_time",
                "This close time is more than 30 days out. Double-check that it is intentional.",
            );
        }
    }

    if (PLACEHOLDER_PATTERN.test(draft.resolution_source)) {
        addIssue(
            issues,
            "error",
            "resolution_source",
            "Resolution source needs a real, verifiable source of truth.",
        );
    }

    if (
        !/official|public|livestream|schedule|announcement|leaderboard|devpost|website|dashboard|scoreboard/i.test(
            draft.resolution_source,
        )
    ) {
        addIssue(
            issues,
            "warning",
            "resolution_source",
            "Consider naming a more explicit public source so resolution is easy to audit.",
        );
    }

    if (!/^Resolves\b/i.test(draft.resolution_rules)) {
        addIssue(
            issues,
            "warning",
            "resolution_rules",
            "Resolution rules should start with 'Resolves...' so they read like an explicit settlement rule.",
        );
    }

    if (PLACEHOLDER_PATTERN.test(draft.resolution_rules)) {
        addIssue(
            issues,
            "error",
            "resolution_rules",
            "Resolution rules still contain placeholders and are not ready to save.",
        );
    }

    if (!draft.suggested_resolver) {
        addIssue(
            issues,
            "warning",
            "suggested_resolver",
            "Add a neutral resolver suggestion so admins know who should verify the result.",
        );
    } else if (CREATOR_RESOLVER_PATTERN.test(draft.suggested_resolver)) {
        addIssue(
            issues,
            "warning",
            "suggested_resolver",
            "Suggested resolver appears to be the creator or a conflicted party. Pick a neutral third party.",
        );
    }

    if (
        !draft.resolution_source ||
        !draft.resolution_rules ||
        !draft.title ||
        !draft.description
    ) {
        addIssue(
            issues,
            "error",
            "general",
            "Draft is missing one or more required fields.",
        );
    }

    return {
        canSave: !issues.some((issue) => issue.severity === "error"),
        issues,
    };
}

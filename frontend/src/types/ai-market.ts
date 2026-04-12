/** Quality rating assigned by the AI to the generated market draft. */
export type MarketDraftQuality = "good" | "warn" | "reject";
export type MarketDraftIssueSeverity = "error" | "warning";

/**
 * Structured market draft produced by the Gemini AI from a natural-language input.
 * This is a draft only and must be reviewed and confirmed by a human before saving.
 */
export interface MarketDraft {
    title: string;
    description: string;
    market_type: "binary" | "multi";
    outcomes: string[];
    /** ISO 8601 datetime string for when the market should close. */
    close_time: string;
    resolution_source: string;
    resolution_rules: string;
    /** Suggested role or entity that should resolve this market. */
    suggested_resolver: string;
    /** One-to-two sentence explanation of why this structure was chosen. */
    ai_reasoning: string;
    quality: MarketDraftQuality;
    /** Human-readable warnings. Empty when quality === "good". */
    quality_warnings: string[];
}

export interface MarketDraftValidationIssue {
    field:
        | "title"
        | "description"
        | "market_type"
        | "outcomes"
        | "close_time"
        | "resolution_source"
        | "resolution_rules"
        | "suggested_resolver"
        | "general";
    severity: MarketDraftIssueSeverity;
    message: string;
}

export interface MarketDraftValidation {
    canSave: boolean;
    issues: MarketDraftValidationIssue[];
}

/** Return type from the generateMarketDraft server action. */
export interface GenerateMarketDraftResult {
    draft: MarketDraft | null;
    validation: MarketDraftValidation | null;
    error: string | null;
    usedFallback: boolean;
}

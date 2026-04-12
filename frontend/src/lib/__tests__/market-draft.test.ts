import { describe, expect, it } from "vitest";
import {
    buildFallbackDraft,
    coerceMarketDraft,
    validateMarketDraft,
} from "../market-draft";

describe("market draft helpers", () => {
    it("coerces a clean Gemini payload into a draft", () => {
        const draft = coerceMarketDraft({
            title: "Will judging end before 5 PM tomorrow?",
            description:
                "Tracks whether official judging finishes before 5 PM local time.",
            market_type: "binary",
            outcomes: ["Yes", "No"],
            close_time: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
            resolution_source: "Official hackathon stage announcements",
            resolution_rules:
                "Resolves YES if judging concludes before 5:00 PM local time. Resolves NO otherwise.",
            suggested_resolver: "Hackathon organizer",
            ai_reasoning: "Binary is best for a yes or no timing question.",
            quality: "good",
            quality_warnings: [],
        });

        expect(draft.market_type).toBe("binary");
        expect(draft.outcomes).toEqual(["Yes", "No"]);
    });

    it("flags subjective markets as unsaveable", () => {
        const draft = coerceMarketDraft({
            title: "Will the pizza taste good tonight?",
            description: "A market about whether the pizza is tasty.",
            market_type: "binary",
            outcomes: ["Yes", "No"],
            close_time: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
            resolution_source: "Community vote",
            resolution_rules:
                "Resolves YES if the pizza tastes good to most attendees.",
            suggested_resolver: "Hackathon organizer",
            ai_reasoning: "This is subjective.",
            quality: "reject",
            quality_warnings: ["The market is too subjective to resolve fairly."],
        });

        const review = validateMarketDraft(draft);

        expect(review.canSave).toBe(false);
        expect(
            review.issues.some((issue) => issue.severity === "error"),
        ).toBe(true);
    });

    it("builds a conservative fallback draft when Gemini output breaks", () => {
        const draft = buildFallbackDraft(
            "Create a market for whether judging ends before 5 PM tomorrow",
            "Unexpected token",
        );

        expect(draft.outcomes).toEqual(["Yes", "No"]);
        expect(draft.quality).toBe("warn");
        expect(draft.quality_warnings[0]).toContain("Unexpected token");
    });
});

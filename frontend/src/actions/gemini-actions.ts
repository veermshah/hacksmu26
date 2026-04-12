"use server";

import type { GenerateMarketDraftResult } from "@/types/ai-market";
import {
    buildFallbackDraft,
    coerceMarketDraft,
    validateMarketDraft,
} from "@/lib/market-draft";

const GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
const MAX_INPUT_LENGTH = 600;

function buildPrompt(userInput: string, nowIso: string): string {
    return `You are HackOdds Draft, an assistant that turns rough hackathon market ideas into fair, objective prediction market drafts.

Current UTC timestamp: ${nowIso}

Return exactly one JSON object and nothing else.

Required output schema:
{
  "title": string,
  "description": string,
  "market_type": "binary" | "multi",
  "outcomes": string[],
  "close_time": string,
  "resolution_source": string,
  "resolution_rules": string,
  "suggested_resolver": string,
  "ai_reasoning": string,
  "quality": "good" | "warn" | "reject",
  "quality_warnings": string[]
}

Market drafting rules:
- Create objective, clearly resolvable, non-ambiguous, fair markets.
- Use "binary" only for clear Yes/No questions. Use "multi" only when 3 to 6 mutually exclusive outcomes are better.
- Binary outcomes must be ["Yes", "No"].
- Make the title crisp and trader-friendly. Prefer titles that start with "Will" or "Which".
- Make the description 1 to 2 sentences and add context without repeating the title.
- close_time must be valid ISO 8601 in UTC.
- Interpret relative dates like "tomorrow" against the current UTC timestamp above.
- Set close_time before the event resolves so trading stops first.
- resolution_source must name a public, verifiable source of truth. Never use placeholder sources.
- resolution_rules must begin with "Resolves..." and state exactly how the market settles.
- suggested_resolver must be a neutral third party or role, never the creator.
- ai_reasoning should explain the market structure, time choice, and resolver choice in 1 to 2 sentences.

Quality policy:
- quality = "reject" when the market is subjective, impossible to resolve, missing a real source of truth, harmful, discriminatory, or naturally resolved by the creator.
- quality = "warn" when the draft is usable but still risky, ambiguous, overlapping, placeholder-heavy, or has a weak source/resolver.
- quality = "good" only when the draft is objective, fair, clearly resolvable, and well sourced.
- quality_warnings must contain every concern. Use [] only for a clearly good market.

Examples of bad drafts to reject:
- "Will the pizza taste good tonight?"
- "Will my team be the coolest demo?"
- "Will people love our product?"

User input:
"${userInput}"`;
}

function extractJsonPayload(text: string): string {
    const cleaned = text
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();

    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
        return cleaned.slice(start, end + 1);
    }

    return cleaned;
}

export async function generateMarketDraft(
    userInput: string,
): Promise<GenerateMarketDraftResult> {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        return {
            draft: null,
            validation: null,
            error: "Gemini API key is not configured. Add GEMINI_API_KEY to your server env.",
            usedFallback: false,
        };
    }

    const trimmedInput = userInput.trim().slice(0, MAX_INPUT_LENGTH);
    if (!trimmedInput) {
        return {
            draft: null,
            validation: null,
            error: "Please describe the market you want to create.",
            usedFallback: false,
        };
    }

    const nowIso = new Date().toISOString();
    const prompt = buildPrompt(trimmedInput, nowIso);

    try {
        const response = await fetch(`${GEMINI_ENDPOINT}?key=${apiKey}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: {
                    responseMimeType: "application/json",
                    temperature: 0.2,
                    maxOutputTokens: 1024,
                },
            }),
        });

        if (!response.ok) {
            const errText = await response.text().catch(() => response.statusText);
            return {
                draft: null,
                validation: null,
                error: `Gemini API error (${response.status}): ${errText}`,
                usedFallback: false,
            };
        }

        const json = await response.json();
        const text: string = json?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
        if (!text) {
            const fallback = buildFallbackDraft(
                trimmedInput,
                "Gemini returned an empty response.",
            );
            return {
                draft: fallback,
                validation: validateMarketDraft(fallback),
                error: null,
                usedFallback: true,
            };
        }

        try {
            const parsed = JSON.parse(extractJsonPayload(text));
            const draft = coerceMarketDraft(parsed);
            return {
                draft,
                validation: validateMarketDraft(draft),
                error: null,
                usedFallback: false,
            };
        } catch (error) {
            const message =
                error instanceof Error ? error.message : "Invalid Gemini payload.";
            const fallback = buildFallbackDraft(trimmedInput, message);
            return {
                draft: fallback,
                validation: validateMarketDraft(fallback),
                error: null,
                usedFallback: true,
            };
        }
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return {
            draft: null,
            validation: null,
            error: `Failed to reach Gemini: ${message}`,
            usedFallback: false,
        };
    }
}

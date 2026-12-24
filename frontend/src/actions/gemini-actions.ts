"use server";

import type { GenerateMarketDraftResult } from "@/types/ai-market";
import { PublicKey } from "@solana/web3.js";
import { reserveGeminiDraft } from "@/lib/server/gemini-usage";
import { getRateLimiter, LIMITS } from "@/lib/server/rate-limit";
import { getRoleOnchain } from "@/lib/server/roles";
import { getSession } from "@/lib/server/session";
import {
    buildFallbackDraft,
    coerceMarketDraft,
    validateMarketDraft,
} from "@/lib/market-draft";

const GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
const MAX_INPUT_LENGTH = 600;
const GEMINI_RESPONSE_SCHEMA = {
    type: "OBJECT",
    required: [
        "title",
        "description",
        "market_type",
        "outcomes",
        "close_time",
        "resolution_source",
        "resolution_rules",
        "suggested_resolver",
        "ai_reasoning",
        "quality",
        "quality_warnings",
    ],
    properties: {
        title: { type: "STRING" },
        description: { type: "STRING" },
        market_type: { type: "STRING", enum: ["binary", "multi"] },
        outcomes: { type: "ARRAY", items: { type: "STRING" } },
        close_time: { type: "STRING" },
        resolution_source: { type: "STRING" },
        resolution_rules: { type: "STRING" },
        suggested_resolver: { type: "STRING" },
        ai_reasoning: { type: "STRING" },
        quality: { type: "STRING", enum: ["good", "warn", "reject"] },
        quality_warnings: { type: "ARRAY", items: { type: "STRING" } },
    },
} as const;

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

function collectCandidateText(responseJson: unknown): string {
    const candidates = (responseJson as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> })?.candidates;
    if (!Array.isArray(candidates) || candidates.length === 0) {
        return "";
    }

    const texts = candidates
        .flatMap((candidate) => candidate?.content?.parts ?? [])
        .map((part) => (typeof part?.text === "string" ? part.text : ""))
        .filter(Boolean);

    return texts.join("\n").trim();
}

function tryParsePayload(text: string): unknown {
    const fencedMatch = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    const candidate = extractJsonPayload(fencedMatch?.[1] ?? text);
    const attempts = [
        candidate,
        candidate
            .replace(/[\u201C\u201D]/g, '"')
            .replace(/[\u2018\u2019]/g, "'")
            .replace(/\u00A0/g, " ")
            .replace(/,\s*([}\]])/g, "$1"),
    ];

    let lastError: unknown = null;
    for (const attempt of attempts) {
        try {
            return JSON.parse(attempt);
        } catch (error) {
            lastError = error;
        }
    }

    // Some model variants return a quoted JSON string; parse twice in that case.
    try {
        const once = JSON.parse(candidate);
        if (typeof once === "string") {
            return JSON.parse(once);
        }
    } catch (error) {
        lastError = error;
    }

    throw lastError instanceof Error
        ? lastError
        : new Error("Invalid Gemini payload.");
}

function refusal(error: string): GenerateMarketDraftResult {
    return { draft: null, validation: null, error, usedFallback: false };
}

/**
 * AI market drafting for organizers. Requires a SIWS session with the organizer or admin
 * role on chain, is rate limited per wallet, and capped app-wide at GEMINI_DAILY_LIMIT
 * drafts per UTC day (default 200).
 */
export async function generateMarketDraft(
    userInput: string,
): Promise<GenerateMarketDraftResult> {
    const session = await getSession();
    if (!session) return refusal("Sign in as an organizer to use AI drafting.");
    try {
        new PublicKey(session.wallet);
        if ((await getRoleOnchain(session.wallet)) === "player") {
            return refusal("AI drafting is available to approved organizers.");
        }
    } catch {
        return refusal("Could not check your organizer status. Try again.");
    }
    const perWallet = await getRateLimiter().take(`gemini:wallet:${session.wallet}`, LIMITS.geminiWallet);
    if (!perWallet.allowed) return refusal("You've drafted a lot recently. Try again in a few minutes.");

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

    const quota = await reserveGeminiDraft();
    if (!quota.allowed) {
        return refusal(`AI drafting hit today's limit of ${quota.limit} drafts. Write the market by hand or try tomorrow.`);
    }

    const nowIso = new Date().toISOString();
    const prompt = buildPrompt(trimmedInput, nowIso);

    try {
        const response = await fetch(GEMINI_ENDPOINT, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            signal: AbortSignal.timeout(20_000),
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: {
                    responseMimeType: "application/json",
                    responseSchema: GEMINI_RESPONSE_SCHEMA,
                    temperature: 0.2,
                    maxOutputTokens: 1024,
                },
            }),
        });

        if (!response.ok) {
            console.error("[gemini] API error", response.status, await response.text().catch(() => ""));
            return refusal(`AI drafting failed (${response.status}). Try again or write the market by hand.`);
        }

        const json = await response.json();
        const text = collectCandidateText(json);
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
            const parsed = tryParsePayload(text);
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

"use server";

import { revalidatePath } from "next/cache";
import type { MarketDraft } from "@/types/ai-market";
import { coerceMarketDraft, validateMarketDraft } from "@/lib/market-draft";
import { createServerSupabaseClient } from "@/supabase/server";
import { slugify } from "@/lib/utils";

export async function createMarketAction(formData: FormData) {
    const supabase = await createServerSupabaseClient();
    const title = String(formData.get("title") ?? "");
    const description = String(formData.get("description") ?? "");
    const marketType = String(formData.get("marketType") ?? "binary");
    const closeTime = String(formData.get("closeTime") ?? "");
    const resolutionSource = String(formData.get("resolutionSource") ?? "");
    const resolutionRules = String(formData.get("resolutionRules") ?? "");
    const suggestedResolver = String(formData.get("suggestedResolver") ?? "");
    const aiReasoning = String(formData.get("aiReasoning") ?? "");
    const aiQuality = String(formData.get("aiQuality") ?? "warn");
    const aiWarnings = String(formData.get("aiWarnings") ?? "")
        .split("\n")
        .map((item) => item.trim())
        .filter(Boolean);
    const outcomes = String(formData.get("outcomes") ?? "Yes,No")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);

    let draft: MarketDraft;
    try {
        draft = coerceMarketDraft({
            title,
            description,
            market_type: marketType,
            outcomes,
            close_time: closeTime,
            resolution_source: resolutionSource,
            resolution_rules: resolutionRules,
            suggested_resolver: suggestedResolver,
            ai_reasoning: aiReasoning,
            quality:
                aiQuality === "good" || aiQuality === "warn" || aiQuality === "reject"
                    ? aiQuality
                    : "warn",
            quality_warnings: aiWarnings,
        });
    } catch (error) {
        return {
            ok: false,
            message:
                error instanceof Error
                    ? error.message
                    : "Draft is malformed and could not be saved.",
        };
    }

    const validation = validateMarketDraft(draft);

    if (!validation.canSave) {
        return {
            ok: false,
            message: validation.issues
                .filter((issue) => issue.severity === "error")
                .map((issue) => issue.message)
                .join(" "),
        };
    }

    if (!supabase) {
        return { ok: true, message: "Market created in mock mode." };
    }

    const { data: market, error } = await supabase
        .from("markets")
        .insert({
            title: draft.title,
            slug: slugify(draft.title),
            description: draft.description,
            market_type: draft.market_type,
            close_time: draft.close_time,
            resolution_source: draft.resolution_source,
            resolution_rules: draft.resolution_rules,
            status: "upcoming",
            created_by: "00000000-0000-0000-0000-000000000001",
            dispute_window_minutes: 60,
        })
        .select("*")
        .single();

    if (error || !market) {
        return {
            ok: false,
            message: error?.message ?? "Failed to create market.",
        };
    }

    await supabase.from("market_outcomes").insert(
        draft.outcomes.map((label) => ({
            market_id: market.id,
            label,
            symbol: slugify(label).toUpperCase(),
            current_price: 1 / draft.outcomes.length,
            volume: 0,
        })),
    );

    revalidatePath("/admin");
    revalidatePath("/markets");
    return { ok: true, message: "Market created." };
}

export async function updateMarketAction(formData: FormData) {
    const supabase = await createServerSupabaseClient();
    const marketId = String(formData.get("marketId") ?? "");
    const title = String(formData.get("title") ?? "");
    const description = String(formData.get("description") ?? "");

    if (!supabase) {
        return { ok: true, message: "Market updated in mock mode." };
    }

    const { data: market } = await supabase
        .from("markets")
        .select("status")
        .eq("id", marketId)
        .single();
    if (!market || market.status !== "upcoming") {
        return { ok: false, message: "Only upcoming markets can be edited." };
    }

    await supabase
        .from("markets")
        .update({ title, description, slug: slugify(title) })
        .eq("id", marketId);

    revalidatePath("/admin");
    revalidatePath("/markets");
    return { ok: true, message: "Market updated." };
}

export async function closeMarketAction(marketId: string): Promise<void> {
    const supabase = await createServerSupabaseClient();
    if (!supabase) {
        return;
    }

    await supabase
        .from("markets")
        .update({ status: "closed" })
        .eq("id", marketId);
    revalidatePath("/admin");
    revalidatePath("/markets");
}

export async function resolveMarketAction(formData: FormData): Promise<void> {
    const supabase = await createServerSupabaseClient();
    const marketId = String(formData.get("marketId") ?? "");
    const resolverId = String(formData.get("resolverId") ?? "");
    const winningOutcomeId = String(formData.get("winningOutcomeId") ?? "");
    const notes = String(formData.get("resolutionNotes") ?? "");
    const sourceUrl = String(formData.get("resolutionSourceUrl") ?? "");

    if (!supabase) {
        return;
    }

    const { data: market } = await supabase
        .from("markets")
        .select("created_by,status")
        .eq("id", marketId)
        .single();

    if (!market) {
        return;
    }

    if (market.created_by === resolverId) {
        return;
    }

    if (market.status === "resolved") {
        return;
    }

    await supabase
        .from("markets")
        .update({
            status: "resolved",
            resolved_by: resolverId,
            resolved_at: new Date().toISOString(),
        })
        .eq("id", marketId);

    await supabase.from("market_resolutions").insert({
        market_id: marketId,
        resolved_by: resolverId,
        winning_outcome_id: winningOutcomeId || null,
        resolution_notes: notes,
        resolution_source_url: sourceUrl,
    });

    await supabase
        .from("market_outcomes")
        .update({ is_winner: false, current_price: 0 })
        .eq("market_id", marketId);

    if (winningOutcomeId) {
        await supabase
            .from("market_outcomes")
            .update({ is_winner: true, current_price: 1 })
            .eq("id", winningOutcomeId);
    }

    revalidatePath("/admin");
    revalidatePath("/markets");
    revalidatePath("/portfolio");
}

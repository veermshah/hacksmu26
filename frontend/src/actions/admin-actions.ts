"use server";

import { revalidatePath } from "next/cache";
import type { MarketDraft } from "@/types/ai-market";
import { coerceMarketDraft, validateMarketDraft } from "@/lib/market-draft";
import {
    getInitialMarketStatus,
    validateClosePermission,
    validateResolutionPermission,
    withDerivedMarketStatus,
} from "@/lib/market-status";
import { getCurrentUser } from "@/services/auth.service";
import { createServerSupabaseClient } from "@/supabase/server";
import { slugify } from "@/lib/utils";
import { isUuid } from "@/lib/uuid";

export async function createMarketAction(formData: FormData) {
    const supabase = await createServerSupabaseClient();
    const currentUser = await getCurrentUser();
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
    const resolverUserId =
        String(formData.get("resolverUserId") ?? "").trim() || null;
    const creatorAttestationAccepted =
        String(formData.get("creatorAttestationAccepted") ?? "").toLowerCase() ===
            "true" ||
        String(formData.get("creatorAttestationAccepted") ?? "").toLowerCase() ===
            "on";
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

    if (!resolverUserId) {
        return {
            ok: false,
            message: "Please assign a resolver before creating the market.",
        };
    }

    if (!creatorAttestationAccepted) {
        return {
            ok: false,
            message: "Creator fairness attestation is required before creating the market.",
        };
    }

    if (resolverUserId && resolverUserId === currentUser.id) {
        return {
            ok: false,
            message: "Creator cannot also be the assigned resolver.",
        };
    }

    if (!supabase) {
        return {
            ok: true,
            message: "Market created in mock mode.",
            market: null,
        };
    }

    if (!isUuid(currentUser.id)) {
        return {
            ok: false,
            message:
                "Connected wallet is not provisioned in Supabase yet. Reconnect after fixing wallet auto-provisioning or add this wallet to the users table first.",
            market: null,
        };
    }

    if (!isUuid(resolverUserId)) {
        return {
            ok: false,
            message: "Assigned resolver is invalid. Pick a real Supabase user.",
            market: null,
        };
    }

    const status = getInitialMarketStatus({
        close_time: draft.close_time,
        resolver_user_id: resolverUserId,
        creator_attestation_accepted: creatorAttestationAccepted,
        resolver_attestation_accepted: false,
    });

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
            status,
            created_by: currentUser.id,
            resolver_user_id: resolverUserId,
            creator_attestation_accepted: creatorAttestationAccepted,
            creator_attested_at: creatorAttestationAccepted
                ? new Date().toISOString()
                : null,
            resolver_attestation_accepted: false,
            resolver_attested_at: null,
            dispute_window_minutes: 60,
        })
        .select("*")
        .single();

    if (error || !market) {
        return {
            ok: false,
            message: error?.message ?? "Failed to create market.",
            market: null,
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
    return {
        ok: true,
        message: "Market created.",
        market: {
            id: market.id,
            slug: market.slug,
            title: market.title,
            marketType: market.market_type,
            closeTime: market.close_time,
            outcomes: draft.outcomes,
        },
    };
}

export async function attachOnchainMarketAction(input: {
    marketId: string;
    onchainMarketId: string;
}) {
    const supabase = await createServerSupabaseClient();
    const currentUser = await getCurrentUser();

    if (!supabase) {
        return { ok: true, message: "Linked in mock mode." };
    }

    if (!isUuid(currentUser.id) || !isUuid(input.marketId) || !input.onchainMarketId.trim()) {
        return { ok: false, message: "Invalid market linkage payload." };
    }

    const { data: market } = await supabase
        .from("markets")
        .select("id, created_by, resolver_user_id, slug")
        .eq("id", input.marketId)
        .single();

    if (!market) {
        return { ok: false, message: "Market not found." };
    }

    if (market.created_by !== currentUser.id && market.resolver_user_id !== currentUser.id) {
        return { ok: false, message: "Only the creator or assigned resolver can link on-chain state." };
    }

    const { error } = await supabase
        .from("markets")
        .update({ onchain_market_id: input.onchainMarketId })
        .eq("id", input.marketId);

    if (error) {
        return { ok: false, message: error.message };
    }

    revalidatePath("/admin");
    revalidatePath("/markets");
    revalidatePath(`/markets/${market.slug}`);
    return { ok: true, message: "On-chain market linked." };
}

export async function updateMarketAction(formData: FormData) {
    const supabase = await createServerSupabaseClient();
    const marketId = String(formData.get("marketId") ?? "");
    const title = String(formData.get("title") ?? "");
    const description = String(formData.get("description") ?? "");

    if (!supabase) {
        return { ok: true, message: "Market updated in mock mode." };
    }

    if (!isUuid(marketId)) {
        return { ok: false, message: "Invalid market id." };
    }

    const { data: market } = await supabase
        .from("markets")
        .select("status, close_time, resolved_at, resolver_user_id, creator_attestation_accepted, resolver_attestation_accepted")
        .eq("id", marketId)
        .single();
    if (!market) {
        return { ok: false, message: "Market not found." };
    }

    const normalized = withDerivedMarketStatus(market);
    if (!["draft", "pending_attestation", "upcoming"].includes(normalized.status)) {
        return {
            ok: false,
            message: "Only draft or pre-live markets can be edited.",
        };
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
    const currentUser = await getCurrentUser();
    if (!supabase) {
        return;
    }

    if (!isUuid(currentUser.id) || !isUuid(marketId)) {
        return;
    }

    const { data: market } = await supabase
        .from("markets")
        .select("*")
        .eq("id", marketId)
        .single();
    if (!market) {
        return;
    }

    if (market.resolver_user_id !== currentUser.id) {
        return;
    }

    const closeGuard = validateClosePermission(withDerivedMarketStatus(market));
    if (closeGuard) {
        return;
    }

    await supabase
        .from("markets")
        .update({ status: "closed" })
        .eq("id", marketId);
    revalidatePath("/admin");
    revalidatePath("/markets");
}

export async function acknowledgeMarketFairnessAction(
    marketId: string,
    role: "creator" | "resolver",
) {
    const supabase = await createServerSupabaseClient();
    const currentUser = await getCurrentUser();
    if (!supabase) {
        return { ok: true, message: "Attestation accepted in mock mode." };
    }

    if (!isUuid(currentUser.id) || !isUuid(marketId)) {
        return { ok: false, message: "Wallet user is not provisioned correctly." };
    }

    const { data: market } = await supabase
        .from("markets")
        .select("*")
        .eq("id", marketId)
        .single();
    if (!market) {
        return { ok: false, message: "Market not found." };
    }

    if (role === "creator" && market.created_by !== currentUser.id) {
        return { ok: false, message: "Only the creator can accept creator attestation." };
    }

    if (role === "resolver" && market.resolver_user_id !== currentUser.id) {
        return { ok: false, message: "Only the assigned resolver can accept resolver attestation." };
    }

    const patch =
        role === "creator"
            ? {
                  creator_attestation_accepted: true,
                  creator_attested_at: new Date().toISOString(),
              }
            : {
                  resolver_attestation_accepted: true,
                  resolver_attested_at: new Date().toISOString(),
              };

    const nextMarket = {
        ...market,
        ...patch,
    };
    const nextStatus = getInitialMarketStatus({
        close_time: nextMarket.close_time,
        resolver_user_id: nextMarket.resolver_user_id,
        creator_attestation_accepted: nextMarket.creator_attestation_accepted,
        resolver_attestation_accepted: nextMarket.resolver_attestation_accepted,
    });

    await supabase
        .from("markets")
        .update({
            ...patch,
            status: nextStatus,
        })
        .eq("id", marketId);

    revalidatePath("/admin");
    revalidatePath("/resolver");
    revalidatePath("/markets");
    revalidatePath(`/markets/${market.slug}`);
    return {
        ok: true,
        message:
            role === "creator"
                ? "Creator attestation accepted."
                : "Resolver attestation accepted.",
    };
}

export async function submitMarketResolutionAction(input: {
    marketId: string;
    winningOutcomeId: string;
    resolutionNotes: string;
    resolutionSourceUrl: string;
}) {
    const formData = new FormData();
    formData.set("marketId", input.marketId);
    formData.set("winningOutcomeId", input.winningOutcomeId);
    formData.set("resolutionNotes", input.resolutionNotes);
    formData.set("resolutionSourceUrl", input.resolutionSourceUrl);
    return resolveMarketAction(formData);
}

export async function resolveMarketAction(formData: FormData) {
    const supabase = await createServerSupabaseClient();
    const currentUser = await getCurrentUser();
    const marketId = String(formData.get("marketId") ?? "");
    const winningOutcomeId = String(formData.get("winningOutcomeId") ?? "");
    const notes = String(formData.get("resolutionNotes") ?? "");
    const sourceUrl = String(formData.get("resolutionSourceUrl") ?? "");

    if (!supabase) {
        return { ok: true, message: "Resolved in mock mode." };
    }

    if (!isUuid(currentUser.id) || !isUuid(marketId) || !isUuid(winningOutcomeId)) {
        return {
            ok: false,
            message:
                "Resolution could not be submitted because the wallet user or selected outcome is invalid.",
        };
    }

    if (!notes.trim()) {
        return { ok: false, message: "Resolution notes are required." };
    }

    const { data: market } = await supabase
        .from("markets")
        .select("created_by,status")
        .eq("id", marketId)
        .single();
    const { data: outcomes } = await supabase
        .from("market_outcomes")
        .select("*")
        .eq("market_id", marketId);

    if (!market || !outcomes) {
        return { ok: false, message: "Market not found." };
    }

    const marketRow = await supabase
        .from("markets")
        .select("*")
        .eq("id", marketId)
        .single();
    if (!marketRow.data) {
        return { ok: false, message: "Market not found." };
    }

    const resolutionGuard = validateResolutionPermission({
        market: withDerivedMarketStatus(marketRow.data),
        resolverUserId: currentUser.id,
        winningOutcomeId,
        outcomes,
    });
    if (resolutionGuard) {
        return { ok: false, message: resolutionGuard };
    }

    await supabase
        .from("markets")
        .update({
            status: "resolved",
            resolved_by: currentUser.id,
            resolved_at: new Date().toISOString(),
        })
        .eq("id", marketId);

    await supabase.from("market_resolutions").insert({
        market_id: marketId,
        resolved_by: currentUser.id,
        winning_outcome_id: winningOutcomeId || null,
        resolution_notes: notes || "Resolved by assigned resolver.",
        resolution_source_url: sourceUrl || "",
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
    revalidatePath("/resolver");
    revalidatePath("/markets");
    revalidatePath(`/markets/${marketRow.data.slug}`);
    revalidatePath("/portfolio");
    return { ok: true, message: "Resolution submitted." };
}

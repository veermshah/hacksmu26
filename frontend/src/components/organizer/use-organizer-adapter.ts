"use client";

import { useMemo } from "react";
import { useOrganizer } from "@/hooks/use-organizer";

/**
 * UI-side view of the organizer write hook. The spec lists no organizer writes in the data layer, so this
 * assumes `useOrganizer()` in src/hooks/use-organizer.ts with the call shapes below (each builds, signs and
 * sends through /api/tx/sponsor or a server action, then resolves).
 */

export interface CreateEventInput {
    name: string;
    startsAt: string;
    endsAt: string;
}

export interface CreateMarketInput {
    eventSlug: string;
    question: string;
    outcomes: string[];
    closeTime: string;
    /** LMSR liquidity parameter b, in whole credits. */
    liquidityB: number;
    rules: string;
    resolutionSource: string;
}

interface RawOrganizer {
    createEvent?: (input: CreateEventInput) => Promise<unknown>;
    createMarket?: (input: CreateMarketInput) => Promise<unknown>;
    closeMarket?: (slug: string) => Promise<unknown>;
    resolveMarket?: (slug: string, winningOutcome: number) => Promise<unknown>;
    pending?: unknown;
}

function field(result: unknown, key: string): string | null {
    if (result && typeof result === "object") {
        const value = (result as Record<string, unknown>)[key];
        return typeof value === "string" ? value : null;
    }
    return null;
}

function unavailable(): never {
    throw new Error("This action isn’t available yet.");
}

export function useOrganizerAdapter() {
    const raw = useOrganizer() as unknown as RawOrganizer;
    return useMemo(
        () => ({
            pending: Boolean(raw.pending),
            async createEvent(input: CreateEventInput) {
                if (!raw.createEvent) unavailable();
                const result = await raw.createEvent(input);
                return { slug: field(result, "slug"), inviteCode: field(result, "inviteCode") ?? field(result, "invite_code") };
            },
            async createMarket(input: CreateMarketInput) {
                if (!raw.createMarket) unavailable();
                const result = await raw.createMarket(input);
                return { slug: field(result, "slug") };
            },
            async closeMarket(slug: string) {
                if (!raw.closeMarket) unavailable();
                await raw.closeMarket(slug);
            },
            async resolveMarket(slug: string, winningOutcome: number) {
                if (!raw.resolveMarket) unavailable();
                await raw.resolveMarket(slug, winningOutcome);
            },
        }),
        [raw],
    );
}

import { describe, expect, it } from "vitest";
import type { Market, MarketOutcome } from "@/types/domain";
import {
    deriveMarketStatus,
    getInitialMarketStatus,
    validateResolutionPermission,
    validateTradePermission,
} from "../market-status";

function buildMarket(overrides: Partial<Market> = {}): Market {
    return {
        id: "market-1",
        title: "Will judging end before 5 PM?",
        slug: "judging-before-5",
        description: "Tracks whether judging ends before 5 PM.",
        market_type: "binary",
        resolution_source: "Official stage announcements",
        resolution_rules:
            "Resolves YES if judging concludes before 5 PM local time. Resolves NO otherwise.",
        status: "active",
        close_time: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        resolved_at: null,
        created_by: "creator-1",
        resolver_user_id: "resolver-1",
        creator_attestation_accepted: true,
        resolver_attestation_accepted: true,
        creator_attested_at: new Date().toISOString(),
        resolver_attested_at: new Date().toISOString(),
        resolved_by: null,
        dispute_window_minutes: 60,
        onchain_market_id: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        ...overrides,
    };
}

function buildOutcome(overrides: Partial<MarketOutcome> = {}): MarketOutcome {
    return {
        id: "outcome-1",
        market_id: "market-1",
        label: "Yes",
        symbol: "YES",
        current_price: 0.5,
        volume: 0,
        is_winner: null,
        created_at: new Date().toISOString(),
        ...overrides,
    };
}

describe("market status rules", () => {
    it("keeps a resolver-assigned market pending until both attest", () => {
        const market = buildMarket({ resolver_attestation_accepted: false });
        expect(deriveMarketStatus(market)).toBe("pending_attestation");
    });

    it("makes a fully configured future market active immediately when no open time exists", () => {
        expect(
            getInitialMarketStatus({
                close_time: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
                resolver_user_id: null,
                creator_attestation_accepted: false,
                resolver_attestation_accepted: false,
            }),
        ).toBe("active");
    });

    it("blocks resolver trading on their assigned market", () => {
        const market = buildMarket();
        expect(validateTradePermission(market, "resolver-1")).toBe(
            "Assigned resolver cannot trade on this market.",
        );
    });

    it("blocks creator from resolving their own market", () => {
        const market = buildMarket({
            status: "closed",
            close_time: new Date(Date.now() - 1000).toISOString(),
            resolver_user_id: "creator-1",
        });
        const outcome = buildOutcome();
        expect(
            validateResolutionPermission({
                market,
                resolverUserId: "creator-1",
                winningOutcomeId: outcome.id,
                outcomes: [outcome],
            }),
        ).toBe("Creator cannot resolve their own market.");
    });

    it("allows the assigned resolver to resolve after market close", () => {
        const market = buildMarket({
            status: "closed",
            close_time: new Date(Date.now() - 1000).toISOString(),
        });
        const outcome = buildOutcome();
        expect(
            validateResolutionPermission({
                market,
                resolverUserId: "resolver-1",
                winningOutcomeId: outcome.id,
                outcomes: [outcome],
            }),
        ).toBeNull();
    });

    it("rejects a winning outcome from another market", () => {
        const market = buildMarket({
            status: "closed",
            close_time: new Date(Date.now() - 1000).toISOString(),
        });
        const foreignOutcome = buildOutcome({ market_id: "market-2" });
        expect(
            validateResolutionPermission({
                market,
                resolverUserId: "resolver-1",
                winningOutcomeId: foreignOutcome.id,
                outcomes: [foreignOutcome],
            }),
        ).toBe("Winning outcome must belong to this market.");
    });
});

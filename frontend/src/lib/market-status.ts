import type { Market, MarketOutcome, MarketStatus } from "@/types/domain";

type MarketStatusSource = Pick<
    Market,
    | "status"
    | "close_time"
    | "resolved_at"
    | "resolver_user_id"
    | "creator_attestation_accepted"
    | "resolver_attestation_accepted"
>;

export function deriveMarketStatus(
    market: MarketStatusSource,
    now = new Date(),
): MarketStatus {
    if (market.status === "cancelled") return "cancelled";
    if (market.status === "resolved" || market.resolved_at) return "resolved";
    if (market.status === "draft") return "draft";
    if (market.status === "closed") return "closed";

    if (
        market.resolver_user_id &&
        (!market.creator_attestation_accepted ||
            !market.resolver_attestation_accepted)
    ) {
        return "pending_attestation";
    }

    const closeTimeMs = Date.parse(market.close_time);
    if (!Number.isFinite(closeTimeMs)) {
        return "draft";
    }

    if (closeTimeMs <= now.getTime()) {
        return "closed";
    }

    if (market.status === "upcoming") {
        return "active";
    }

    return "active";
}

export function withDerivedMarketStatus<T extends MarketStatusSource>(
    market: T,
    now = new Date(),
): T & { status: MarketStatus } {
    return {
        ...market,
        status: deriveMarketStatus(market, now),
    };
}

export function getInitialMarketStatus(input: {
    close_time: string;
    resolver_user_id?: string | null;
    creator_attestation_accepted?: boolean;
    resolver_attestation_accepted?: boolean;
}): MarketStatus {
    const closeTimeMs = Date.parse(input.close_time);
    if (!Number.isFinite(closeTimeMs)) return "draft";

    if (
        input.resolver_user_id &&
        (!input.creator_attestation_accepted ||
            !input.resolver_attestation_accepted)
    ) {
        return "pending_attestation";
    }

    return closeTimeMs <= Date.now() ? "closed" : "active";
}

export function validateTradePermission(market: Market, userId: string): string | null {
    const status = deriveMarketStatus(market);
    if (status !== "active") {
        return "Market is not active for trading.";
    }

    if (market.resolver_user_id && market.resolver_user_id === userId) {
        return "Assigned resolver cannot trade on this market.";
    }

    return null;
}

export function validateClosePermission(market: Market): string | null {
    const status = deriveMarketStatus(market);
    if (status === "resolved") return "Resolved markets cannot be closed again.";
    if (status === "cancelled") return "Cancelled markets cannot be closed.";
    if (status === "closed") return "Market is already closed.";
    if (status === "draft") return "Draft markets cannot be closed.";
    if (status === "pending_attestation") {
        return "Markets awaiting attestation cannot be closed.";
    }
    return null;
}

export function validateResolutionPermission(input: {
    market: Market;
    resolverUserId: string;
    winningOutcomeId: string;
    outcomes: MarketOutcome[];
}): string | null {
    const { market, resolverUserId, winningOutcomeId, outcomes } = input;
    const status = deriveMarketStatus(market);

    if (market.created_by === resolverUserId) {
        return "Creator cannot resolve their own market.";
    }

    if (!market.resolver_user_id) {
        return "This market does not have an assigned resolver yet.";
    }

    if (market.resolver_user_id !== resolverUserId) {
        return "Only the assigned resolver can submit a resolution.";
    }

    if (status !== "closed") {
        return "A market can only be resolved after trading has closed.";
    }

    if (!winningOutcomeId) {
        return "A winning outcome is required.";
    }

    const outcomeBelongsToMarket = outcomes.some(
        (outcome) =>
            outcome.id === winningOutcomeId && outcome.market_id === market.id,
    );
    if (!outcomeBelongsToMarket) {
        return "Winning outcome must belong to this market.";
    }

    return null;
}

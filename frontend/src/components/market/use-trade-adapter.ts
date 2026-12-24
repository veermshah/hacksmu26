"use client";

import { useCallback, useMemo } from "react";
import { useTrade } from "@/hooks/use-trade";
import type { MarketDetail } from "@/types/app";

/**
 * UI-side view of useTrade(market) (spec: { quoteBuy, quoteSell, buy, sell, claim, pending, error }).
 * Assumed call shapes: quoteBuy(outcome, shares), quoteSell(outcome, shares), buy(outcome, shares, maxCost),
 * sell(outcome, shares, minProceeds), claim(). Quotes may be sync or async. All amounts in whole credits/shares.
 */

export interface TradeQuote {
    side: "buy" | "sell";
    outcome: number;
    shares: number;
    /** Credits paid (buy) or received (sell). */
    amount: number;
    avgPrice: number;
    /** Price of the outcome after the trade, 0..1. */
    newPrice: number;
    /** Credits paid out if this outcome wins (1 credit per share). */
    maxPayout: number;
}

export interface TradeResult {
    signature: string | null;
}

/** Slippage tolerance applied to max cost / min proceeds. */
export const SLIPPAGE = 0.01;

type QuoteFn = (outcome: number, shares: number) => unknown;
interface RawTrade {
    quoteBuy?: QuoteFn;
    quoteSell?: QuoteFn;
    buy?: (outcome: number, shares: number, maxCost?: number) => Promise<unknown>;
    sell?: (outcome: number, shares: number, minProceeds?: number) => Promise<unknown>;
    claim?: () => Promise<unknown>;
    pending?: unknown;
    error?: unknown;
}

function num(value: unknown): number | null {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "bigint") return Number(value);
    return null;
}

function normalizeQuote(raw: unknown, side: "buy" | "sell", outcome: number, shares: number): TradeQuote | null {
    if (raw === null || raw === undefined) return null;
    if (typeof raw === "number") {
        return { side, outcome, shares, amount: raw, avgPrice: shares > 0 ? raw / shares : 0, newPrice: NaN, maxPayout: shares };
    }
    const r = raw as Record<string, unknown>;
    const amount = num(r.cost) ?? num(r.proceeds) ?? num(r.amount) ?? num(r.total);
    if (amount === null) return null;
    const qShares = num(r.shares) ?? shares;
    const newPrices = Array.isArray(r.newPrices) ? (r.newPrices as unknown[]) : Array.isArray(r.pricesAfter) ? (r.pricesAfter as unknown[]) : null;
    const newPrice = num(r.newPrice) ?? num(r.priceAfter) ?? (newPrices ? num(newPrices[outcome]) : null) ?? NaN;
    return {
        side,
        outcome,
        shares: qShares,
        amount,
        avgPrice: num(r.avgPrice) ?? num(r.averagePrice) ?? (qShares > 0 ? amount / qShares : 0),
        newPrice,
        maxPayout: num(r.maxPayout) ?? num(r.payout) ?? qShares,
    };
}

function signatureOf(result: unknown): string | null {
    if (typeof result === "string") return result;
    if (result && typeof result === "object") {
        const sig = (result as { signature?: unknown; txid?: unknown }).signature ?? (result as { txid?: unknown }).txid;
        return typeof sig === "string" ? sig : null;
    }
    return null;
}

export function errorMessage(error: unknown): string | null {
    if (!error) return null;
    const text = error instanceof Error ? error.message : typeof error === "string" ? error : JSON.stringify(error);
    const known: [RegExp, string][] = [
        [/InsufficientBalance/i, "You don’t have enough credits for that."],
        [/InsufficientShares/i, "You don’t hold that many shares."],
        [/SlippageExceeded/i, "The price moved before your trade landed. Check the new quote and try again."],
        [/MarketClosedForTrading|MarketNotOpen/i, "Trading on this market has closed."],
        [/NothingToClaim/i, "There’s nothing to claim on this market."],
        [/AlreadyClaimed/i, "You’ve already claimed this market."],
        [/rate.?limit|429/i, "You’re trading fast. Wait a few seconds and try again."],
        [/User rejected|rejected the request|cancel/i, "You cancelled the signature request."],
    ];
    for (const [pattern, message] of known) {
        if (pattern.test(text)) return message;
    }
    return text.length > 160 ? "The transaction failed. Please try again." : text;
}

export function useTradeAdapter(market: MarketDetail) {
    const raw = useTrade(market as never) as unknown as RawTrade;

    const quote = useCallback(
        async (side: "buy" | "sell", outcome: number, shares: number): Promise<TradeQuote | null> => {
            if (!(shares > 0)) return null;
            const fn = side === "buy" ? raw.quoteBuy : raw.quoteSell;
            if (!fn) return null;
            try {
                return normalizeQuote(await fn(outcome, shares), side, outcome, shares);
            } catch {
                return null;
            }
        },
        [raw],
    );

    /** Largest share amount whose buy cost fits in `budget` credits (binary search over quoteBuy). */
    const quoteBuyForBudget = useCallback(
        async (outcome: number, budget: number): Promise<TradeQuote | null> => {
            if (!(budget > 0)) return null;
            let lo = 0;
            let hi = budget / Math.max(0.01, market.outcomes[outcome]?.price ?? 0.5) * 2 + 1;
            let best: TradeQuote | null = null;
            for (let i = 0; i < 28; i++) {
                const mid = (lo + hi) / 2;
                const q = await quote("buy", outcome, mid);
                if (q && q.amount <= budget) {
                    best = q;
                    lo = mid;
                } else {
                    hi = mid;
                }
            }
            if (!best) return null;
            const rounded = Math.floor(best.shares * 100) / 100;
            return rounded > 0 ? ((await quote("buy", outcome, rounded)) ?? best) : null;
        },
        [quote, market.outcomes],
    );

    const buy = useCallback(
        async (q: TradeQuote): Promise<TradeResult> => {
            if (!raw.buy) throw new Error("Trading is not available right now.");
            return { signature: signatureOf(await raw.buy(q.outcome, q.shares, q.amount * (1 + SLIPPAGE))) };
        },
        [raw],
    );

    const sell = useCallback(
        async (q: TradeQuote): Promise<TradeResult> => {
            if (!raw.sell) throw new Error("Trading is not available right now.");
            return { signature: signatureOf(await raw.sell(q.outcome, q.shares, q.amount * (1 - SLIPPAGE))) };
        },
        [raw],
    );

    const claim = useCallback(async (): Promise<TradeResult> => {
        if (!raw.claim) throw new Error("Claiming is not available right now.");
        return { signature: signatureOf(await raw.claim()) };
    }, [raw]);

    return useMemo(
        () => ({
            quote,
            quoteBuyForBudget,
            buy,
            sell,
            claim,
            pending: Boolean(raw.pending),
            error: errorMessage(raw.error),
        }),
        [quote, quoteBuyForBudget, buy, sell, claim, raw.pending, raw.error],
    );
}

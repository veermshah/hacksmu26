import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createServerSupabaseClient } from "@/supabase/server";
import {
    mockBalances,
    mockMarkets,
    mockOutcomes,
    mockPositions,
    mockTrades,
} from "@/lib/mock-data";
import { updatePricesAfterTrade } from "@/lib/odds";
import { validateTradePermission, withDerivedMarketStatus } from "@/lib/market-status";

const tradeInputSchema = z.object({
    userId: z.string().min(1),
    marketId: z.string().min(1),
    outcomeId: z.string().min(1),
    quantity: z.number().positive(),
});

export type PlaceTradeInput = z.infer<typeof tradeInputSchema>;

export async function placeTrade(input: PlaceTradeInput) {
    const validated = tradeInputSchema.parse(input);
    const supabase = await createServerSupabaseClient();

    if (!supabase) {
        // ── Mock (no Supabase) path ────────────────────────────────────────
        const market = mockMarkets.find(
            (item) => item.id === validated.marketId,
        );
        if (!market) {
            return { ok: false, message: "Market not found." };
        }
        const normalizedMarket = withDerivedMarketStatus(market);
        const tradeGuard = validateTradePermission(normalizedMarket, validated.userId);
        if (tradeGuard) {
            return { ok: false, message: tradeGuard };
        }

        const outcome = mockOutcomes.find((o) => o.id === validated.outcomeId);
        const price = outcome?.current_price ?? 0.5;
        const totalCost = validated.quantity * price;

        const balance = mockBalances.find(
            (b) => b.user_id === validated.userId,
        );
        if (!balance || balance.balance < totalCost) {
            return { ok: false, message: "Insufficient credits." };
        }

        balance.balance -= totalCost;

        const existing = mockPositions.find(
            (p) =>
                p.user_id === validated.userId &&
                p.market_id === validated.marketId &&
                p.outcome_id === validated.outcomeId,
        );

        if (existing) {
            const nextQuantity = existing.quantity + validated.quantity;
            existing.avg_cost =
                (existing.avg_cost * existing.quantity + totalCost) /
                nextQuantity;
            existing.quantity = nextQuantity;
            existing.updated_at = new Date().toISOString();
        } else {
            mockPositions.push({
                id: randomUUID(),
                user_id: validated.userId,
                market_id: validated.marketId,
                outcome_id: validated.outcomeId,
                quantity: validated.quantity,
                avg_cost: price,
                unrealized_pnl: 0,
                realized_pnl: 0,
                updated_at: new Date().toISOString(),
            });
        }

        if (outcome) {
            outcome.volume += totalCost;

            // Normalize ALL outcomes in the market so percentages sum to 100%.
            const marketOutcomes = mockOutcomes.filter(
                (o) => o.market_id === validated.marketId,
            );
            const tradedIdx = marketOutcomes.findIndex(
                (o) => o.id === validated.outcomeId,
            );

            if (tradedIdx !== -1) {
                const rawPrices = marketOutcomes.map((o) => o.current_price);
                const newPrices = updatePricesAfterTrade(
                    rawPrices,
                    tradedIdx,
                    validated.quantity,
                );
                marketOutcomes.forEach((o, i) => {
                    o.current_price = newPrices[i];
                });
            }
        }

        mockTrades.push({
            id: randomUUID(),
            user_id: validated.userId,
            market_id: validated.marketId,
            outcome_id: validated.outcomeId,
            side: "buy",
            quantity: validated.quantity,
            price,
            total_cost: totalCost,
            tx_signature: null,
            created_at: new Date().toISOString(),
        });

        revalidatePath("/markets");
        revalidatePath("/portfolio");
        return {
            ok: true,
            message: "Trade placed successfully.",
            estimatedCost: totalCost,
        };
    }

    // ── Supabase path ──────────────────────────────────────────────────────
    const { data: outcome } = await supabase
        .from("market_outcomes")
        .select("*")
        .eq("id", validated.outcomeId)
        .single();

    if (!outcome) {
        return { ok: false, message: "Outcome not found." };
    }

    const { data: market } = await supabase
        .from("markets")
        .select("*")
        .eq("id", validated.marketId)
        .single();

    if (!market) {
        return { ok: false, message: "Market not found." };
    }

    const normalizedMarket = withDerivedMarketStatus(market as typeof market);
    const tradeGuard = validateTradePermission(
        normalizedMarket,
        validated.userId,
    );
    if (tradeGuard) {
        return { ok: false, message: tradeGuard };
    }

    const price = Number(outcome.current_price);
    const totalCost = validated.quantity * price;

    const { data: balance } = await supabase
        .from("user_balances")
        .select("*")
        .eq("user_id", validated.userId)
        .single();

    if (!balance || Number(balance.balance) < totalCost) {
        return { ok: false, message: "Insufficient credits." };
    }

    await supabase
        .from("user_balances")
        .update({ balance: Number(balance.balance) - totalCost })
        .eq("user_id", validated.userId);

    const { data: existingPosition } = await supabase
        .from("positions")
        .select("*")
        .eq("user_id", validated.userId)
        .eq("market_id", validated.marketId)
        .eq("outcome_id", validated.outcomeId)
        .single();

    if (existingPosition) {
        const nextQuantity =
            Number(existingPosition.quantity) + validated.quantity;
        const nextAvgCost =
            (Number(existingPosition.avg_cost) *
                Number(existingPosition.quantity) +
                totalCost) /
            nextQuantity;

        await supabase
            .from("positions")
            .update({ quantity: nextQuantity, avg_cost: nextAvgCost })
            .eq("id", existingPosition.id);
    } else {
        await supabase.from("positions").insert({
            user_id: validated.userId,
            market_id: validated.marketId,
            outcome_id: validated.outcomeId,
            quantity: validated.quantity,
            avg_cost: price,
            unrealized_pnl: 0,
            realized_pnl: 0,
        });
    }

    await supabase.from("trades").insert({
        user_id: validated.userId,
        market_id: validated.marketId,
        outcome_id: validated.outcomeId,
        side: "buy",
        quantity: validated.quantity,
        price,
        total_cost: totalCost,
        tx_signature: null,
    });

    // Fetch ALL outcomes for this market, normalize prices, and write them all back.
    // This guarantees the displayed percentages always sum to 100%.
    const { data: allOutcomes } = await supabase
        .from("market_outcomes")
        .select("id, current_price, volume")
        .eq("market_id", validated.marketId)
        .order("id");

    if (allOutcomes && allOutcomes.length > 0) {
        const tradedIdx = allOutcomes.findIndex(
            (o) => o.id === validated.outcomeId,
        );

        if (tradedIdx !== -1) {
            const rawPrices = allOutcomes.map((o) => Number(o.current_price));
            const newPrices = updatePricesAfterTrade(
                rawPrices,
                tradedIdx,
                validated.quantity,
            );

            await Promise.all(
                allOutcomes.map((o, i) =>
                    supabase
                        .from("market_outcomes")
                        .update({
                            current_price: newPrices[i],
                            ...(o.id === validated.outcomeId
                                ? {
                                      volume:
                                          Number(o.volume ?? 0) + totalCost,
                                  }
                                : {}),
                        })
                        .eq("id", o.id),
                ),
            );
        }
    }

    await supabase.from("activity_events").insert({
        user_id: validated.userId,
        market_id: validated.marketId,
        event_type: "trade_placed",
        metadata: {
            outcome_id: validated.outcomeId,
            quantity: validated.quantity,
            price,
            total_cost: totalCost,
        },
    });

    revalidatePath("/markets");
    revalidatePath(`/markets/${validated.marketId}`);
    revalidatePath("/portfolio");
    return {
        ok: true,
        message: "Trade placed successfully.",
        estimatedCost: totalCost,
    };
}

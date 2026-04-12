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
        const market = mockMarkets.find(
            (item) => item.id === validated.marketId,
        );
        if (!market || market.status !== "active") {
            return { ok: false, message: "Market is not active for trading." };
        }
        if (market.resolved_by === validated.userId) {
            return {
                ok: false,
                message: "Resolver cannot trade on this market.",
            };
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
            // TODO: Replace with a real pricing curve (LMSR / CPMM / orderbook hybrid).
            outcome.current_price = Math.min(
                0.95,
                outcome.current_price + validated.quantity * 0.0001,
            );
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

    // Use a transaction-style flow with deterministic updates for MVP consistency.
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

    if (!market || market.status !== "active") {
        return { ok: false, message: "Market is not active for trading." };
    }

    if (market.resolved_by && market.resolved_by === validated.userId) {
        return { ok: false, message: "Resolver cannot trade on this market." };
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

    const updatedPrice = Math.min(
        0.95,
        Number(outcome.current_price) + validated.quantity * 0.0001,
    );
    await supabase
        .from("market_outcomes")
        .update({
            current_price: updatedPrice,
            volume: Number(outcome.volume) + totalCost,
        })
        .eq("id", validated.outcomeId);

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
    revalidatePath("/activity");

    return {
        ok: true,
        message: "Trade placed successfully.",
        estimatedCost: totalCost,
    };
}

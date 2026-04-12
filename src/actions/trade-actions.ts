"use server";

import { placeTrade } from "@/services/trade-engine.service";

export async function placeTradeAction(formData: FormData) {
    const userId = String(formData.get("userId") ?? "");
    const marketId = String(formData.get("marketId") ?? "");
    const outcomeId = String(formData.get("outcomeId") ?? "");
    const quantity = Number(formData.get("quantity") ?? 0);

    try {
        return await placeTrade({
            userId,
            marketId,
            outcomeId,
            quantity,
        });
    } catch (error) {
        return {
            ok: false,
            message:
                error instanceof Error
                    ? error.message
                    : "Could not place trade.",
        };
    }
}

"use client";

import { useMemo, useState, useTransition } from "react";
import { Market, MarketOutcome } from "@/types/domain";
import { OutcomeSelector } from "@/components/market/outcome-selector";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { placeTradeAction } from "@/actions/trade-actions";
import { formatCredits } from "@/lib/format";
import { validateTradePermission } from "@/lib/market-status";

interface TradeFormProps {
    userId: string;
    market: Market;
    marketId: string;
    outcomes: MarketOutcome[];
}

export function TradeForm({ userId, market, marketId, outcomes }: TradeFormProps) {
    const [selectedOutcomeId, setSelectedOutcomeId] = useState(
        outcomes[0]?.id ?? "",
    );
    const [quantity, setQuantity] = useState("100");
    const [message, setMessage] = useState<string | null>(null);
    const [isPending, startTransition] = useTransition();

    const selectedOutcome = useMemo(
        () => outcomes.find((outcome) => outcome.id === selectedOutcomeId),
        [outcomes, selectedOutcomeId],
    );

    const estimatedCost =
        Number(quantity || 0) * (selectedOutcome?.current_price ?? 0);
    const estimatedPayout = Number(quantity || 0);
    const tradeGuard = validateTradePermission(market, userId);

    const handleSubmit = () => {
        if (tradeGuard) {
            setMessage(tradeGuard);
            return;
        }
        startTransition(async () => {
            const formData = new FormData();
            formData.append("userId", userId);
            formData.append("marketId", marketId);
            formData.append("outcomeId", selectedOutcomeId);
            formData.append("quantity", quantity);

            const result = await placeTradeAction(formData);
            setMessage(result.message);
        });
    };

    return (
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <h3 className="text-lg font-semibold">Place Trade</h3>
            <OutcomeSelector
                outcomes={outcomes}
                selectedOutcomeId={selectedOutcomeId}
                onSelect={setSelectedOutcomeId}
            />
            <div>
                <label
                    htmlFor="qty"
                    className="mb-1 block text-xs text-slate-400"
                >
                    Quantity (shares)
                </label>
                <Input
                    id="qty"
                    type="number"
                    min="1"
                    value={quantity}
                    onChange={(event) => setQuantity(event.target.value)}
                />
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl border border-slate-800 p-3">
                    <p className="text-slate-400">Estimated Cost</p>
                    <p className="font-semibold">
                        {formatCredits(estimatedCost)} credits
                    </p>
                </div>
                <div className="rounded-xl border border-slate-800 p-3">
                    <p className="text-slate-400">Estimated Max Payout</p>
                    <p className="font-semibold">
                        {formatCredits(estimatedPayout)} credits
                    </p>
                </div>
            </div>
            <Button
                className="w-full"
                onClick={handleSubmit}
                disabled={isPending || !selectedOutcomeId || Boolean(tradeGuard)}
            >
                {isPending ? "Submitting..." : "Place Trade"}
            </Button>
            {tradeGuard ? (
                <p className="text-sm text-amber-300">{tradeGuard}</p>
            ) : null}
            {message ? (
                <p className="text-sm text-slate-300">{message}</p>
            ) : null}
        </div>
    );
}

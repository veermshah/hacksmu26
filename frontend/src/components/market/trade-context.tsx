"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { MarketDetail } from "@/types/app";

export interface Holding {
    outcome: number;
    shares: number;
}

interface TradeState {
    market: MarketDetail;
    holdings: Holding[];
    outcome: number;
    side: "buy" | "sell";
    sheetOpen: boolean;
    select: (outcome: number, side?: "buy" | "sell") => void;
    setSide: (side: "buy" | "sell") => void;
    closeSheet: () => void;
}

const TradeContext = createContext<TradeState | null>(null);

export function useTradeState() {
    const ctx = useContext(TradeContext);
    if (!ctx) throw new Error("useTradeState must be used inside <TradeProvider>");
    return ctx;
}

const DESKTOP = "(min-width: 1024px)";

export function TradeProvider({
    market,
    holdings,
    children,
}: {
    market: MarketDetail;
    holdings: Holding[];
    children: ReactNode;
}) {
    const leading = [...market.outcomes].sort((a, b) => b.price - a.price)[0]?.index ?? 0;
    const [outcome, setOutcome] = useState(market.outcomes.length === 2 ? 0 : leading);
    const [side, setSide] = useState<"buy" | "sell">("buy");
    const [sheetOpen, setSheetOpen] = useState(false);

    const select = useCallback((next: number, nextSide?: "buy" | "sell") => {
        setOutcome(next);
        if (nextSide) setSide(nextSide);
        if (window.matchMedia(DESKTOP).matches) {
            document.getElementById("trade-panel")?.querySelector<HTMLInputElement>("input")?.focus();
        } else {
            setSheetOpen(true);
        }
    }, []);

    const closeSheet = useCallback(() => setSheetOpen(false), []);

    const value = useMemo(
        () => ({ market, holdings, outcome, side, sheetOpen, select, setSide, closeSheet }),
        [market, holdings, outcome, side, sheetOpen, select, closeSheet],
    );

    return <TradeContext.Provider value={value}>{children}</TradeContext.Provider>;
}

"use client";

import { formatPercent, isTradingOpen } from "@/components/ui/format";
import { isBinaryYesNo, outcomeColor } from "@/components/ui/outcome-color";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useTradeState } from "./trade-context";
import { TradePanel } from "./trade-panel";

/** Desktop: sticky side panel. */
export function TradeAside() {
    return (
        <div className="hidden lg:block">
            <div className="sticky top-24">
                <TradePanel id="trade-panel" />
            </div>
        </div>
    );
}

/** Mobile: quick-buy bar above the tab bar plus the bottom sheet. */
export function MobileTradeBar() {
    const { market, select, sheetOpen, closeSheet, outcome } = useTradeState();
    const tradable = isTradingOpen(market);
    const labels = market.outcomes.map((o) => o.label);
    const selectedLabel = market.outcomes.find((o) => o.index === outcome)?.label ?? "";

    return (
        <>
            {tradable ? (
                <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-t border-line bg-bg/95 px-4 py-3 backdrop-blur-md md:bottom-0 lg:hidden">
                    {isBinaryYesNo(labels) || market.outcomes.length === 2 ? (
                        <div className="grid grid-cols-2 gap-2">
                            {market.outcomes.map((o) => (
                                <button
                                    key={o.index}
                                    type="button"
                                    onClick={() => select(o.index, "buy")}
                                    className="flex h-12 items-center justify-center gap-2 rounded-xl text-base font-bold text-bg"
                                    style={{ background: outcomeColor(o.index, o.label) }}
                                >
                                    <span className="truncate">Buy {o.label}</span>
                                    <span className="tabular opacity-80">{formatPercent(o.price)}</span>
                                </button>
                            ))}
                        </div>
                    ) : (
                        <Button block size="lg" onClick={() => select(outcome, "buy")}>
                            Trade this market
                        </Button>
                    )}
                </div>
            ) : null}
            <Sheet open={sheetOpen} onClose={closeSheet} title={selectedLabel ? `Trade ${selectedLabel}` : "Trade"}>
                {sheetOpen ? <TradePanel onDone={closeSheet} className="border-0 p-0 shadow-none" /> : null}
            </Sheet>
        </>
    );
}

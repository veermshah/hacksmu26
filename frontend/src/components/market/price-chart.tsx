"use client";

import { useMemo } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { format } from "date-fns";
import { formatPercent } from "@/components/ui/format";
import { outcomeColor } from "@/components/ui/outcome-color";
import type { MarketDetail } from "@/types/app";
import { buildPriceHistory } from "./lmsr-view";
import { useReducedMotion } from "./use-reduced-motion";

export function PriceChart({ market }: { market: Pick<MarketDetail, "liquidityB" | "outcomes" | "recentTrades"> }) {
    const data = useMemo(() => buildPriceHistory(market), [market]);
    const reducedMotion = useReducedMotion();
    const summary = market.outcomes.map((o) => `${o.label} ${formatPercent(o.price)}`).join(", ");
    const hasTrades = market.recentTrades.length > 0;

    return (
        <figure className="m-0">
            <div role="img" aria-label={`Price history. Current odds: ${summary}.`} className="h-56 w-full sm:h-64">
                <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
                        <CartesianGrid stroke="var(--line)" strokeDasharray="3 6" vertical={false} />
                        <XAxis
                            dataKey="t"
                            type="number"
                            scale="time"
                            domain={["dataMin", "dataMax"]}
                            tickFormatter={(t: number) => format(new Date(t), "h:mm a")}
                            tick={{ fill: "var(--faint)", fontSize: 11 }}
                            axisLine={false}
                            tickLine={false}
                            minTickGap={48}
                        />
                        <YAxis
                            domain={[0, 1]}
                            ticks={[0, 0.25, 0.5, 0.75, 1]}
                            tickFormatter={(v: number) => `${Math.round(v * 100)}%`}
                            tick={{ fill: "var(--faint)", fontSize: 11 }}
                            axisLine={false}
                            tickLine={false}
                            width={44}
                        />
                        <Tooltip
                            cursor={{ stroke: "var(--line-strong)" }}
                            contentStyle={{
                                background: "var(--surface)",
                                border: "1px solid var(--line-strong)",
                                borderRadius: 12,
                                color: "var(--fg)",
                                fontSize: 12,
                            }}
                            labelFormatter={(t) => format(new Date(Number(t)), "MMM d, h:mm:ss a")}
                            formatter={(value, name) => {
                                const index = Number(String(name).slice(1));
                                return [formatPercent(Number(value)), market.outcomes[index]?.label ?? String(name)];
                            }}
                        />
                        {market.outcomes.map((outcome) => (
                            <Line
                                key={outcome.index}
                                type="stepAfter"
                                dataKey={`o${outcome.index}`}
                                stroke={outcomeColor(outcome.index, outcome.label)}
                                strokeWidth={2.25}
                                dot={false}
                                activeDot={{ r: 4 }}
                                isAnimationActive={!reducedMotion}
                            />
                        ))}
                    </LineChart>
                </ResponsiveContainer>
            </div>
            <figcaption className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                {market.outcomes.map((outcome) => (
                    <span key={outcome.index} className="inline-flex items-center gap-1.5">
                        <span aria-hidden className="size-2 rounded-full" style={{ background: outcomeColor(outcome.index, outcome.label) }} />
                        {outcome.label}
                    </span>
                ))}
                {!hasTrades ? <span className="text-faint">No trades yet. Odds start even.</span> : null}
            </figcaption>
        </figure>
    );
}

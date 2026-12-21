import type { MarketDetail, TradeRecord } from "@/types/app";

/** LMSR prices from outcome quantities (display only; quotes come from useTrade). */
export function lmsrPrices(q: number[], b: number): number[] {
    if (q.length === 0) return [];
    if (!(b > 0)) return q.map(() => 1 / q.length);
    const scaled = q.map((value) => value / b);
    const max = Math.max(...scaled);
    const exps = scaled.map((value) => Math.exp(value - max));
    const sum = exps.reduce((acc, value) => acc + value, 0);
    return exps.map((value) => value / sum);
}

export interface PricePoint {
    t: number;
    [outcomeKey: `o${number}`]: number;
}

/** Price history derived from each trade's q_after, oldest first, ending at "now". */
export function buildPriceHistory(market: Pick<MarketDetail, "liquidityB" | "outcomes" | "recentTrades">): PricePoint[] {
    const n = market.outcomes.length;
    const toPoint = (t: number, prices: number[]): PricePoint => {
        const point: PricePoint = { t };
        prices.forEach((price, i) => {
            point[`o${i}`] = price;
        });
        return point;
    };

    const trades = [...market.recentTrades]
        .filter((trade: TradeRecord) => Array.isArray(trade.qAfter) && trade.qAfter.length === n)
        .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

    const current = market.outcomes.map((outcome) => outcome.price);
    const now = Date.now();
    if (trades.length === 0) {
        return [toPoint(now - 60 * 60 * 1000, current), toPoint(now, current)];
    }

    const firstTime = new Date(trades[0].timestamp).getTime();
    const points: PricePoint[] = [toPoint(firstTime - 60 * 1000, Array.from({ length: n }, () => 1 / n))];
    for (const trade of trades) {
        points.push(toPoint(new Date(trade.timestamp).getTime(), lmsrPrices(trade.qAfter, market.liquidityB)));
    }
    points.push(toPoint(Math.max(now, points[points.length - 1].t + 1), current));
    return points;
}

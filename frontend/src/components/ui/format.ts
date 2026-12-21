import { format, formatDistanceToNowStrict, isAfter, isBefore } from "date-fns";

const creditFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const compactFormatter = new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
});

/** Credits as "1,234.5"; compact as "12.3K". */
export function formatCredits(value: number, options: { compact?: boolean } = {}): string {
    if (!Number.isFinite(value)) return "0";
    if (options.compact && Math.abs(value) >= 10_000) {
        return compactFormatter.format(value);
    }
    return creditFormatter.format(value);
}

export function formatSignedCredits(value: number): string {
    const sign = value > 0 ? "+" : value < 0 ? "−" : "";
    return `${sign}${formatCredits(Math.abs(value))}`;
}

/** Probability 0..1 as "62%", with "<1%" and ">99%" at the edges. */
export function formatPercent(value: number): string {
    const clamped = Math.max(0, Math.min(1, value));
    if (clamped > 0 && clamped < 0.005) return "<1%";
    if (clamped < 1 && clamped > 0.995) return ">99%";
    return `${Math.round(clamped * 100)}%`;
}

/** Share price in credits, e.g. "0.62". */
export function formatPrice(value: number): string {
    return Math.max(0, Math.min(1, value)).toFixed(2);
}

export function formatShares(value: number): string {
    return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value);
}

export function shortWallet(wallet: string, length = 4): string {
    if (!wallet || wallet.length <= length * 2 + 1) return wallet;
    return `${wallet.slice(0, length)}…${wallet.slice(-length)}`;
}

export function displayNameFor(row: { displayName: string | null; wallet: string }): string {
    return row.displayName?.trim() || shortWallet(row.wallet);
}

export function timeAgo(iso: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    return `${formatDistanceToNowStrict(date)} ago`;
}

/** "closes in 3 hours" / "closed 2 days ago". */
export function closeLabel(closeTime: string, status: string): string {
    const date = new Date(closeTime);
    if (Number.isNaN(date.getTime())) return "";
    if (status === "resolved") return "Resolved";
    if (status === "closed" || isBefore(date, new Date())) {
        return `Closed ${formatDistanceToNowStrict(date)} ago`;
    }
    return `Closes in ${formatDistanceToNowStrict(date)}`;
}

export function formatDateTime(iso: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    return format(date, "MMM d, h:mm a");
}

export function formatDateRange(startIso: string, endIso: string): string {
    const start = new Date(startIso);
    const end = new Date(endIso);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return "";
    const sameDay = format(start, "yyyy-MM-dd") === format(end, "yyyy-MM-dd");
    if (sameDay) return `${format(start, "MMM d")}, ${format(start, "h:mm a")} to ${format(end, "h:mm a")}`;
    return `${format(start, "MMM d")} to ${format(end, "MMM d, yyyy")}`;
}

export type EventPhase = "live" | "upcoming" | "ended";

export function eventPhase(startsAt: string, endsAt: string, now = new Date()): EventPhase {
    if (isAfter(new Date(startsAt), now)) return "upcoming";
    if (isBefore(new Date(endsAt), now)) return "ended";
    return "live";
}

/** True once a market's close time has passed. */
export function isPastClose(closeTime: string, now = Date.now()): boolean {
    return new Date(closeTime).getTime() <= now;
}

/** Whether players can still trade: open status and before close time. */
export function isTradingOpen(market: { status: string; closeTime: string }): boolean {
    return market.status === "open" && !isPastClose(market.closeTime);
}

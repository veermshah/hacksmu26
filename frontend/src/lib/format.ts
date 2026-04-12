export function formatCredits(value: number): string {
    return new Intl.NumberFormat("en-US", {
        maximumFractionDigits: 2,
    }).format(value);
}

/** Format a single probability (0–1) as a whole-number percentage. */
export function formatPercent(value: number): string {
    return `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
}

export function formatDateTime(value: string): string {
    return new Date(value).toLocaleString();
}

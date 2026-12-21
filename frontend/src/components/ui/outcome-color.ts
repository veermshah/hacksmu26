const PALETTE = ["var(--o0)", "var(--o1)", "var(--o2)", "var(--o3)", "var(--o4)", "var(--o5)", "var(--o6)", "var(--o7)"];

/** Stable color for an outcome. Binary Yes/No markets get the yes/no tokens. */
export function outcomeColor(index: number, label?: string): string {
    const normalized = label?.trim().toLowerCase();
    if (normalized === "yes") return "var(--yes)";
    if (normalized === "no") return "var(--no)";
    return PALETTE[index % PALETTE.length];
}

export function isBinaryYesNo(labels: string[]): boolean {
    return (
        labels.length === 2 &&
        labels[0].trim().toLowerCase() === "yes" &&
        labels[1].trim().toLowerCase() === "no"
    );
}

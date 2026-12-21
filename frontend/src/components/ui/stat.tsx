import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Stat({
    label,
    value,
    hint,
    className,
    tone,
}: {
    label: string;
    value: ReactNode;
    hint?: ReactNode;
    className?: string;
    tone?: "yes" | "no";
}) {
    return (
        <div className={cn("min-w-0", className)}>
            <dt className="text-xs font-medium uppercase tracking-wide text-faint">{label}</dt>
            <dd
                className={cn(
                    "tabular mt-1 truncate font-display text-2xl font-bold",
                    tone === "yes" && "text-yes",
                    tone === "no" && "text-no",
                )}
            >
                {value}
            </dd>
            {hint ? <dd className="mt-0.5 text-xs text-muted">{hint}</dd> : null}
        </div>
    );
}

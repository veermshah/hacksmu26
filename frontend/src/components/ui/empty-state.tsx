import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function EmptyState({
    icon: Icon,
    title,
    description,
    action,
    className,
}: {
    icon?: LucideIcon;
    title: string;
    description?: ReactNode;
    action?: ReactNode;
    className?: string;
}) {
    return (
        <div
            className={cn(
                "flex flex-col items-center rounded-card border border-dashed border-line-strong px-6 py-10 text-center",
                className,
            )}
        >
            {Icon ? (
                <span className="mb-3 grid size-11 place-items-center rounded-2xl bg-surface-2 text-muted">
                    <Icon className="size-5" aria-hidden />
                </span>
            ) : null}
            <h3 className="text-base font-semibold">{title}</h3>
            {description ? <p className="mt-1 max-w-sm text-sm text-muted">{description}</p> : null}
            {action ? <div className="mt-5">{action}</div> : null}
        </div>
    );
}

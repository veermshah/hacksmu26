import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            className={cn("rounded-card border border-line bg-surface p-5 shadow-card", className)}
            {...props}
        />
    );
}

export function SectionHeading({
    title,
    action,
    className,
    id,
}: {
    title: string;
    action?: React.ReactNode;
    className?: string;
    id?: string;
}) {
    return (
        <div className={cn("mb-3 flex items-end justify-between gap-3", className)}>
            <h2 id={id} className="text-lg font-semibold tracking-tight">
                {title}
            </h2>
            {action}
        </div>
    );
}

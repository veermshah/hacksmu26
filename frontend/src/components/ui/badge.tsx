import type { HTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
    "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
    {
        variants: {
            tone: {
                neutral: "bg-surface-2 text-muted",
                accent: "bg-accent-soft text-accent-ink",
                yes: "bg-yes-soft text-yes",
                no: "bg-no-soft text-no",
                warn: "bg-warn-soft text-warn",
            },
        },
        defaultVariants: { tone: "neutral" },
    },
);

export function Badge({
    className,
    tone,
    ...props
}: HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
    return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}

export function LiveDot({ className }: { className?: string }) {
    return (
        <span aria-hidden className={cn("relative inline-flex size-2", className)}>
            <span className="absolute inline-flex size-full animate-pulse-dot rounded-full bg-yes" />
        </span>
    );
}

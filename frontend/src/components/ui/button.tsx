import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
    "inline-flex shrink-0 select-none items-center justify-center gap-2 rounded-xl font-semibold transition-[background-color,color,border-color,transform] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
    {
        variants: {
            variant: {
                primary: "bg-accent text-accent-fg hover:brightness-95",
                secondary: "bg-surface-2 text-fg hover:bg-surface-3",
                outline: "border border-line-strong bg-transparent text-fg hover:bg-surface-2",
                ghost: "text-muted hover:bg-surface-2 hover:text-fg",
                danger: "bg-no text-white hover:brightness-110",
                yes: "bg-yes-soft text-yes hover:bg-yes hover:text-bg",
                no: "bg-no-soft text-no hover:bg-no hover:text-bg",
            },
            size: {
                sm: "h-9 px-3 text-sm",
                md: "h-11 px-4 text-sm",
                lg: "h-12 px-6 text-base",
                icon: "size-11",
            },
            block: { true: "w-full shrink" },
        },
        defaultVariants: { variant: "primary", size: "md" },
    },
);

export interface ButtonProps
    extends React.ButtonHTMLAttributes<HTMLButtonElement>,
        VariantProps<typeof buttonVariants> {
    loading?: boolean;
}

export function Button({ className, variant, size, block, loading, disabled, children, ...props }: ButtonProps) {
    return (
        <button
            className={cn(buttonVariants({ variant, size, block }), className)}
            disabled={disabled || loading}
            aria-busy={loading || undefined}
            {...props}
        >
            {loading ? <Spinner /> : null}
            {children}
        </button>
    );
}

export function Spinner({ className }: { className?: string }) {
    return (
        <span
            aria-hidden
            className={cn(
                "inline-block size-4 animate-spin rounded-full border-2 border-current border-r-transparent",
                className,
            )}
        />
    );
}

import type { InputHTMLAttributes, TextareaHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

const fieldBase =
    "w-full rounded-xl border border-line-strong bg-surface-2 px-3.5 text-base text-fg placeholder:text-faint transition-colors hover:border-faint focus-visible:border-accent-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/40 disabled:opacity-60 sm:text-sm";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
    return <input className={cn(fieldBase, "h-11", className)} {...props} />;
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
    return <textarea className={cn(fieldBase, "min-h-24 py-2.5", className)} {...props} />;
}

export function Field({
    label,
    htmlFor,
    hint,
    error,
    children,
    className,
}: {
    label: string;
    htmlFor: string;
    hint?: ReactNode;
    error?: string | null;
    children: ReactNode;
    className?: string;
}) {
    return (
        <div className={cn("space-y-1.5", className)}>
            <label htmlFor={htmlFor} className="block text-sm font-medium text-fg">
                {label}
            </label>
            {children}
            {error ? (
                <p id={`${htmlFor}-error`} className="text-sm text-no" role="alert">
                    {error}
                </p>
            ) : hint ? (
                <p id={`${htmlFor}-hint`} className="text-sm text-muted">
                    {hint}
                </p>
            ) : null}
        </div>
    );
}

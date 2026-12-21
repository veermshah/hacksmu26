import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
    return (
        <svg viewBox="0 0 32 32" aria-hidden className={cn("size-8", className)}>
            <rect width="32" height="32" rx="9" fill="var(--accent)" />
            <path d="M9 22V10m0 6h7m0-6v12" stroke="var(--accent-fg)" strokeWidth="3" strokeLinecap="round" />
            <circle cx="22.5" cy="19" r="3.5" fill="none" stroke="var(--accent-fg)" strokeWidth="3" />
        </svg>
    );
}

export function Wordmark({ className }: { className?: string }) {
    return (
        <span className={cn("inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight", className)}>
            <LogoMark className="size-7" />
            HackOdds
        </span>
    );
}

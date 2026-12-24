import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
    return <div aria-hidden className={cn("skeleton rounded-lg", className)} />;
}

export function SkeletonCard({ lines = 3 }: { lines?: number }) {
    return (
        <div aria-hidden className="space-y-3 rounded-card border border-line bg-surface p-5">
            <Skeleton className="h-5 w-3/4" />
            {Array.from({ length: lines }).map((_, i) => (
                <Skeleton key={i} className="h-9 w-full" />
            ))}
        </div>
    );
}

/** Screen-reader announcement for route-level loading states. */
export function LoadingAnnouncement({ label = "Loading" }: { label?: string }) {
    return (
        <p role="status" className="sr-only">
            {label}
        </p>
    );
}

import { cn } from "@/lib/utils";

export function Avatar({ name, className }: { name: string; className?: string }) {
    const initial = name.replace(/[^a-zA-Z0-9]/g, "").charAt(0).toUpperCase() || "?";
    return (
        <span
            aria-hidden
            className={cn(
                "grid size-7 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-bold text-accent-ink",
                className,
            )}
        >
            {initial}
        </span>
    );
}

"use client";

import { useEffect, useId, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";
import { Spinner } from "@/components/ui/button";

/** Debounced search box that writes ?q= into the URL (server filters the list). */
export function MarketSearch({ placeholder = "Search markets" }: { placeholder?: string }) {
    const router = useRouter();
    const pathname = usePathname();
    const params = useSearchParams();
    const id = useId();
    const initial = params.get("q") ?? "";
    const [value, setValue] = useState(initial);
    const [pending, startTransition] = useTransition();

    useEffect(() => {
        if (value === initial) return;
        const timer = window.setTimeout(() => {
            const next = new URLSearchParams(params.toString());
            if (value.trim()) next.set("q", value.trim());
            else next.delete("q");
            const qs = next.toString();
            startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
        }, 300);
        return () => window.clearTimeout(timer);
    }, [value, initial, params, pathname, router]);

    return (
        <div className="relative w-full sm:max-w-xs">
            <label htmlFor={id} className="sr-only">
                {placeholder}
            </label>
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-faint" aria-hidden />
            <input
                id={id}
                type="search"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder={placeholder}
                className="h-11 w-full rounded-xl border border-line bg-surface pr-10 pl-10 text-base text-fg placeholder:text-faint focus-visible:border-accent-ink focus-visible:outline-none sm:text-sm [&::-webkit-search-cancel-button]:hidden"
            />
            <span className="absolute top-1/2 right-2 -translate-y-1/2">
                {pending ? (
                    <Spinner className="mr-1.5 text-faint" />
                ) : value ? (
                    <button
                        type="button"
                        onClick={() => setValue("")}
                        className="grid size-8 place-items-center rounded-lg text-faint hover:text-fg"
                        aria-label="Clear search"
                    >
                        <X className="size-4" aria-hidden />
                    </button>
                ) : null}
            </span>
        </div>
    );
}

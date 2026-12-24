"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Re-fetches the current route's Server Components on an interval while the tab is visible. */
export function AutoRefresh({ intervalMs = 5000 }: { intervalMs?: number }) {
    const router = useRouter();
    useEffect(() => {
        const timer = window.setInterval(() => {
            if (document.visibilityState === "visible") router.refresh();
        }, intervalMs);
        return () => window.clearInterval(timer);
    }, [router, intervalMs]);
    return null;
}

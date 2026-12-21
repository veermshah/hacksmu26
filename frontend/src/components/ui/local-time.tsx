"use client";

import { useSyncExternalStore } from "react";
import { formatDateRange, formatDateTime } from "./format";

const noop = () => () => {};

/**
 * Renders a time in the viewer's own time zone. Server HTML and the hydration pass render nothing
 * (they can't know the viewer's zone), then the local time appears right after hydration.
 */
export function LocalTime({ iso, end, className }: { iso: string; end?: string; className?: string }) {
    const hydrated = useSyncExternalStore(noop, () => true, () => false);
    const text = hydrated ? (end ? formatDateRange(iso, end) : formatDateTime(iso)) : "";
    return (
        <time dateTime={iso} className={className}>
            {text}
        </time>
    );
}

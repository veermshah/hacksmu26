"use client";

import { useEffect, useState } from "react";
import { Maximize2, Minimize2 } from "lucide-react";

export function FullscreenButton() {
    const [active, setActive] = useState(false);

    useEffect(() => {
        const onChange = () => setActive(Boolean(document.fullscreenElement));
        document.addEventListener("fullscreenchange", onChange);
        return () => document.removeEventListener("fullscreenchange", onChange);
    }, []);

    async function toggle() {
        try {
            if (document.fullscreenElement) await document.exitFullscreen();
            else await document.documentElement.requestFullscreen();
        } catch {
            // Fullscreen can be refused (iframes, some browsers); the view still works windowed.
        }
    }

    return (
        <button
            type="button"
            onClick={toggle}
            className="inline-flex h-10 items-center gap-2 rounded-xl px-3 text-sm font-medium text-faint opacity-60 transition-opacity hover:bg-surface-2 hover:text-fg hover:opacity-100 focus-visible:opacity-100"
        >
            {active ? <Minimize2 className="size-4" aria-hidden /> : <Maximize2 className="size-4" aria-hidden />}
            {active ? "Exit full screen" : "Full screen"}
        </button>
    );
}

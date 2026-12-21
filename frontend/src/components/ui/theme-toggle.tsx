"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

type Theme = "dark" | "light";
const STORAGE_KEY = "hackodds-theme";

/** Inline script for <head>: applies the saved theme before first paint. */
export const themeInitScript = `(function(){try{var t=localStorage.getItem("${STORAGE_KEY}");document.documentElement.dataset.theme=t==="light"?"light":"dark"}catch(e){document.documentElement.dataset.theme="dark"}})();`;

function subscribe(callback: () => void) {
    const observer = new MutationObserver(callback);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
}

function readTheme(): Theme {
    return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

export function ThemeToggle({ className, withLabel = false }: { className?: string; withLabel?: boolean }) {
    const theme = useSyncExternalStore(subscribe, readTheme, () => "dark" as Theme);
    const next: Theme = theme === "dark" ? "light" : "dark";

    function toggle() {
        document.documentElement.dataset.theme = next;
        try {
            localStorage.setItem(STORAGE_KEY, next);
        } catch {
            // Storage can be unavailable (private mode); the theme still applies for this visit.
        }
        const meta = document.querySelector('meta[name="theme-color"]');
        meta?.setAttribute("content", next === "dark" ? "#0a0c10" : "#f6f6f2");
    }

    return (
        <button
            type="button"
            onClick={toggle}
            aria-label={`Switch to ${next} theme`}
            className={cn(
                "inline-flex h-10 items-center gap-2 rounded-xl px-2.5 text-muted hover:bg-surface-2 hover:text-fg",
                className,
            )}
        >
            {theme === "dark" ? <Sun className="size-5" aria-hidden /> : <Moon className="size-5" aria-hidden />}
            {withLabel ? <span className="text-sm font-medium">{next === "light" ? "Light theme" : "Dark theme"}</span> : null}
        </button>
    );
}

import Link from "next/link";
import { cn } from "@/lib/utils";

export interface FilterTab {
    label: string;
    href: string;
    active: boolean;
    count?: number;
}

/** Link-based segmented control: filters live in the URL so they're shareable and work without JS. */
export function FilterTabs({ tabs, label, className }: { tabs: FilterTab[]; label: string; className?: string }) {
    return (
        <nav aria-label={label} className={cn("-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0", className)}>
            <ul className="inline-flex gap-1 rounded-2xl border border-line bg-surface p-1">
                {tabs.map((tab) => (
                    <li key={tab.href}>
                        <Link
                            href={tab.href}
                            scroll={false}
                            aria-current={tab.active ? "page" : undefined}
                            className={cn(
                                "inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-sm font-medium whitespace-nowrap transition-colors",
                                tab.active ? "bg-surface-3 text-fg" : "text-muted hover:text-fg",
                            )}
                        >
                            {tab.label}
                            {typeof tab.count === "number" ? (
                                <span className="tabular text-xs text-faint">{tab.count}</span>
                            ) : null}
                        </Link>
                    </li>
                ))}
            </ul>
        </nav>
    );
}

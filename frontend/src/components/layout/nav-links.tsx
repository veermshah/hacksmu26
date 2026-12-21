"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { canOrganize } from "@/components/session/normalize";
import { useAppSession } from "@/components/session/use-app-session";
import { NAV_ITEMS, isActive } from "./nav-config";

/** Desktop top-bar links. */
export function NavLinks() {
    const pathname = usePathname();
    const { role } = useAppSession();
    const items = NAV_ITEMS.filter((item) => item.href !== "/profile");

    return (
        <ul className="flex items-center gap-1">
            {items.map((item) => {
                const active = isActive(pathname, item);
                return (
                    <li key={item.href}>
                        <Link
                            href={item.href}
                            aria-current={active ? "page" : undefined}
                            className={cn(
                                "inline-flex h-10 items-center rounded-xl px-3 text-sm font-medium transition-colors",
                                active ? "bg-surface-2 text-fg" : "text-muted hover:text-fg",
                            )}
                        >
                            {item.label}
                        </Link>
                    </li>
                );
            })}
            {canOrganize(role) ? (
                <li>
                    <Link
                        href="/organizer"
                        aria-current={pathname.startsWith("/organizer") ? "page" : undefined}
                        className={cn(
                            "inline-flex h-10 items-center rounded-xl px-3 text-sm font-medium transition-colors",
                            pathname.startsWith("/organizer") ? "bg-surface-2 text-fg" : "text-muted hover:text-fg",
                        )}
                    >
                        Organizer
                    </Link>
                </li>
            ) : null}
        </ul>
    );
}

/** Mobile bottom tab bar. */
export function TabBar() {
    const pathname = usePathname();
    return (
        <nav
            aria-label="Primary"
            className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg/90 backdrop-blur-md md:hidden"
        >
            <ul className="mx-auto grid max-w-lg grid-cols-4">
                {NAV_ITEMS.map((item) => {
                    const active = isActive(pathname, item);
                    const Icon = item.icon;
                    return (
                        <li key={item.href}>
                            <Link
                                href={item.href}
                                aria-current={active ? "page" : undefined}
                                className={cn(
                                    "flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors",
                                    active ? "text-fg" : "text-faint hover:text-muted",
                                )}
                            >
                                <span
                                    className={cn(
                                        "grid h-7 w-12 place-items-center rounded-full transition-colors",
                                        active && "bg-accent-soft text-accent-ink",
                                    )}
                                >
                                    <Icon className="size-5" aria-hidden />
                                </span>
                                {item.label}
                            </Link>
                        </li>
                    );
                })}
            </ul>
        </nav>
    );
}

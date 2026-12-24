import { CalendarDays, CircleUser, Trophy, WalletCards, type LucideIcon } from "lucide-react";

export interface NavItem {
    href: string;
    label: string;
    icon: LucideIcon;
    /** Extra path prefixes that should mark this tab active. */
    match: string[];
}

export const NAV_ITEMS: NavItem[] = [
    { href: "/events", label: "Events", icon: CalendarDays, match: ["/events", "/markets", "/join"] },
    { href: "/portfolio", label: "Portfolio", icon: WalletCards, match: ["/portfolio"] },
    { href: "/leaderboard", label: "Leaderboard", icon: Trophy, match: ["/leaderboard"] },
    { href: "/profile", label: "Profile", icon: CircleUser, match: ["/profile", "/organizer", "/onboarding"] },
];

export function isActive(pathname: string, item: NavItem): boolean {
    if (pathname.endsWith("/leaderboard")) return item.href === "/leaderboard";
    return item.match.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

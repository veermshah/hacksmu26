import Link from "next/link";

const navItems = [
    { href: "/about", label: "About" },
    { href: "/markets", label: "Markets" },
    { href: "/nfts", label: "NFTs" },
    { href: "/portfolio", label: "Portfolio" },
    { href: "/resolver", label: "Assigned to Resolve" },
    { href: "/leaderboard", label: "Leaderboard" },
    { href: "/admin", label: "Admin" }
];

export function Sidebar() {
    return (
        <aside className="hidden w-52 shrink-0 border-r border-slate-800/70 p-4 lg:block">
            <nav className="space-y-2">
                {navItems.map((item) => (
                    <Link
                        key={item.href}
                        href={item.href}
                        className="block rounded-lg px-3 py-2 text-sm text-slate-300 transition hover:bg-slate-900 hover:text-white"
                    >
                        {item.label}
                    </Link>
                ))}
            </nav>
        </aside>
    );
}

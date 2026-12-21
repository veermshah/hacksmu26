"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Download, FileText, LayoutDashboard, LogOut, Shield, TriangleAlert, WalletCards } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Skeleton } from "@/components/ui/skeleton";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { Avatar } from "@/components/ui/avatar";
import { formatCredits, shortWallet } from "@/components/ui/format";
import { canOrganize } from "./normalize";
import { signInHref } from "./links";
import { useAppSession } from "./use-app-session";

export function ProfilePanel() {
    const session = useAppSession();
    const router = useRouter();
    const [signingOut, setSigningOut] = useState(false);

    const links = [
        { href: "/portfolio", label: "Portfolio", icon: WalletCards, show: session.status === "authenticated" },
        { href: "/organizer", label: "Organizer dashboard", icon: LayoutDashboard, show: canOrganize(session.role) },
        { href: "/terms", label: "Terms", icon: FileText, show: true },
        { href: "/privacy", label: "Privacy", icon: Shield, show: true },
    ].filter((l) => l.show);

    function exportKey() {
        const json = session.exportGuestKey();
        if (!json || !session.wallet) return;
        const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = `hackodds-guest-wallet-${session.wallet.slice(0, 8)}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1_000);
    }

    async function signOut() {
        setSigningOut(true);
        try {
            await session.signOut();
            router.refresh();
        } finally {
            setSigningOut(false);
        }
    }

    return (
        <div className="space-y-6">
            {session.status === "loading" ? (
                <Skeleton className="h-36 w-full rounded-card" />
            ) : session.status === "authenticated" && session.wallet ? (
                <section className="rounded-card border border-line bg-surface p-5 shadow-card">
                    <div className="flex items-center gap-4">
                        <Avatar name={session.displayName ?? session.wallet} className="size-14 text-xl" />
                        <div className="min-w-0">
                            <p className="truncate text-lg font-semibold">{session.displayName ?? shortWallet(session.wallet)}</p>
                            <p className="font-mono text-sm text-muted" title={session.wallet}>
                                {shortWallet(session.wallet, 6)}
                            </p>
                        </div>
                    </div>
                    <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-line pt-4">
                        <div>
                            <dt className="text-xs uppercase tracking-wide text-faint">Balance</dt>
                            <dd className="tabular mt-1 font-display text-2xl font-bold">
                                {session.balance === null ? "–" : formatCredits(session.balance)}
                            </dd>
                        </div>
                        <div>
                            <dt className="text-xs uppercase tracking-wide text-faint">Role</dt>
                            <dd className="mt-1 font-semibold capitalize">{session.role}</dd>
                        </div>
                    </dl>
                    <div className="mt-4 flex flex-wrap gap-2">
                        <CopyButton value={session.wallet} label="Copy wallet address" />
                    </div>
                </section>
            ) : null}

            {session.status === "authenticated" && session.wallet && session.isGuest ? (
                <section aria-labelledby="guest-wallet-heading" className="rounded-card border border-line bg-surface p-5 shadow-card">
                    <div className="flex items-center gap-2">
                        <h2 id="guest-wallet-heading" className="font-semibold">
                            Guest wallet (this browser only)
                        </h2>
                        <Badge tone="warn">Guest</Badge>
                    </div>
                    <p className="mt-2 flex gap-2 text-sm text-muted">
                        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
                        Clearing your browser data deletes this wallet and its credits. Export the key to keep it; anyone
                        with the file can use this wallet.
                    </p>
                    <Button variant="secondary" className="mt-4" onClick={exportKey}>
                        <Download aria-hidden />
                        Export key
                    </Button>
                </section>
            ) : null}

            {session.status === "loading" || (session.status === "authenticated" && session.wallet) ? null : (
                <section className="rounded-card border border-line bg-surface p-6 text-center shadow-card">
                    <p className="font-semibold">You’re not signed in</p>
                    <p className="mt-1 text-sm text-muted">Sign in to get free credits and start predicting.</p>
                    <Link href={signInHref("/profile")} className={buttonVariants({ size: "lg", className: "mt-5" })}>
                        Sign in
                    </Link>
                </section>
            )}

            <nav aria-label="Account">
                <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
                    {links.map((link) => (
                        <li key={link.href}>
                            <Link href={link.href} className="flex items-center gap-3 px-5 py-4 hover:bg-surface-2">
                                <link.icon className="size-5 text-muted" aria-hidden />
                                <span className="flex-1 font-medium">{link.label}</span>
                                <ChevronRight className="size-4 text-faint" aria-hidden />
                            </Link>
                        </li>
                    ))}
                    <li className="flex items-center justify-between px-3 py-2">
                        <span className="px-2 font-medium">Appearance</span>
                        <ThemeToggle withLabel />
                    </li>
                </ul>
            </nav>

            {session.status === "authenticated" ? (
                <Button variant="outline" block onClick={signOut} loading={signingOut}>
                    <LogOut aria-hidden />
                    Sign out
                </Button>
            ) : null}
        </div>
    );
}

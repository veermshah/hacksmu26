"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { APP_NAME } from "@/lib/constants";
import { WalletConnectButton } from "@/components/wallet/wallet-connect-button";
import { navItems } from "./nav-items";

export function Navbar() {
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

    return (
        <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
            <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-4 py-3">
                <div className="flex items-center gap-3">
                    <button
                        type="button"
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 text-slate-100 transition hover:bg-slate-800 lg:hidden"
                        aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
                        aria-expanded={mobileMenuOpen}
                        onClick={() => setMobileMenuOpen((value) => !value)}
                    >
                        {mobileMenuOpen ? (
                            <X className="h-5 w-5" />
                        ) : (
                            <Menu className="h-5 w-5" />
                        )}
                    </button>
                    <Link
                        href="/"
                        className="text-lg font-bold tracking-tight text-cyan-300"
                    >
                        {APP_NAME}
                    </Link>
                </div>
                <div className="hidden items-center gap-3 lg:flex">
                    <WalletConnectButton />
                </div>
            </div>
            {mobileMenuOpen ? (
                <div className="border-t border-slate-800/80 bg-slate-950/95 px-4 py-4 lg:hidden">
                    <nav className="space-y-1">
                        {navItems.map((item) => (
                            <Link
                                key={item.href}
                                href={item.href}
                                onClick={() => setMobileMenuOpen(false)}
                                className="block rounded-xl px-3 py-3 text-sm text-slate-200 transition hover:bg-slate-900 hover:text-white"
                            >
                                {item.label}
                            </Link>
                        ))}
                    </nav>
                    <div className="mt-4">
                        <WalletConnectButton />
                    </div>
                </div>
            ) : null}
        </header>
    );
}

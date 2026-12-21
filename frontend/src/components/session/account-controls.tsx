"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Coins } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCredits, shortWallet } from "@/components/ui/format";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { signInHref } from "./links";
import { useAppSession } from "./use-app-session";

export function BalancePill({ balance, className }: { balance: number | null; className?: string }) {
    return (
        <Link
            href="/portfolio"
            className={cn(
                "tabular inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm font-semibold hover:border-line-strong",
                className,
            )}
            aria-label={balance === null ? "Your portfolio" : `Balance ${formatCredits(balance)} credits. Open portfolio`}
        >
            <Coins className="size-4 text-accent-ink" aria-hidden />
            {balance === null ? "Portfolio" : formatCredits(balance, { compact: true })}
        </Link>
    );
}

/** Right side of the top bar: sign-in CTA or balance + profile. */
export function AccountControls() {
    const session = useAppSession();
    const pathname = usePathname();

    if (session.status === "loading") {
        return <Skeleton className="h-10 w-28 rounded-xl" />;
    }

    if (session.status !== "authenticated" || !session.wallet) {
        return (
            <Link href={signInHref(pathname)} className={buttonVariants({ size: "sm" })}>
                Sign in
            </Link>
        );
    }

    const name = session.displayName ?? shortWallet(session.wallet);
    return (
        <div className="flex items-center gap-2">
            <BalancePill balance={session.balance} />
            <Link
                href="/profile"
                className="hidden h-10 items-center gap-2 rounded-xl px-2 text-sm font-medium text-muted hover:bg-surface-2 hover:text-fg md:inline-flex"
                aria-label={`Profile: ${name}`}
            >
                <Avatar name={name} />
                <span className="hidden max-w-32 truncate lg:inline">{name}</span>
            </Link>
        </div>
    );
}

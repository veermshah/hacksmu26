"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Coins, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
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

/** Right side of the top bar: sign-in CTA (plus "Play as guest" on devnet) or balance + profile. */
export function AccountControls() {
    const session = useAppSession();
    const pathname = usePathname();
    const router = useRouter();
    const { toast } = useToast();
    const [guestPending, setGuestPending] = useState(false);

    if (session.status === "loading") {
        return <Skeleton className="h-10 w-28 rounded-xl" />;
    }

    async function playAsGuest() {
        setGuestPending(true);
        try {
            await session.signIn({ method: "guest" });
            router.refresh();
            toast({
                tone: "success",
                title: "Playing with a guest wallet",
                description: "It lives in this browser only. Export the key from your profile to keep it.",
            });
        } catch (error) {
            toast({
                tone: "error",
                title: "Guest sign-in didn’t finish",
                description: error instanceof Error ? error.message : "Please try again.",
            });
        } finally {
            setGuestPending(false);
        }
    }

    if (session.status !== "authenticated" || !session.wallet) {
        return (
            <div className="flex items-center gap-1.5">
                {session.guestEnabled ? (
                    <Button
                        variant="ghost"
                        size="sm"
                        className="hidden sm:inline-flex"
                        onClick={playAsGuest}
                        loading={guestPending}
                        title="Guest wallet (this browser only). Clearing browser data deletes it."
                    >
                        {guestPending ? null : <UserRound aria-hidden />}
                        Play as guest
                    </Button>
                ) : null}
                <Link href={signInHref(pathname)} className={buttonVariants({ size: "sm" })}>
                    Sign in
                </Link>
            </div>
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
                {session.isGuest ? <Badge tone="warn">Guest</Badge> : null}
            </Link>
        </div>
    );
}

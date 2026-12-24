"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { signInHref } from "@/components/session/links";
import { useAppSession } from "@/components/session/use-app-session";

/** Signed-in players go straight into the event; everyone else signs in first, then lands there. */
export function JoinGate({ eventSlug, eventName }: { eventSlug: string; eventName: string }) {
    const session = useAppSession();
    const router = useRouter();
    const target = `/events/${eventSlug}`;

    useEffect(() => {
        if (session.status === "authenticated") router.replace(target);
    }, [session.status, router, target]);

    if (session.status === "loading" || session.status === "authenticated") {
        return (
            <div className="space-y-2" role="status">
                <Skeleton className="h-12 w-full rounded-xl" />
                <p className="text-center text-sm text-muted">Taking you to {eventName}…</p>
            </div>
        );
    }

    return (
        <div className="space-y-3">
            <Link href={signInHref(target)} className={buttonVariants({ size: "lg", block: true })}>
                Sign in to join
            </Link>
            <Link href={target} className={buttonVariants({ variant: "ghost", block: true })}>
                Look around first
            </Link>
        </div>
    );
}

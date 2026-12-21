"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RefreshCw, TriangleAlert } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";

export default function AppError({
    error,
    unstable_retry,
}: {
    error: Error & { digest?: string };
    unstable_retry: () => void;
}) {
    useEffect(() => {
        console.error(error);
    }, [error]);

    return (
        <div role="alert" className="mx-auto flex max-w-md flex-col items-center py-16 text-center">
            <span className="mb-4 grid size-12 place-items-center rounded-2xl bg-warn-soft text-warn">
                <TriangleAlert className="size-6" aria-hidden />
            </span>
            <h1 className="font-display text-2xl font-bold">Something went wrong</h1>
            <p className="mt-2 text-muted">
                We couldn’t load this page. Your credits and positions are safe on-chain. Try again in a moment.
            </p>
            {error.digest ? <p className="mt-2 font-mono text-xs text-faint">Ref {error.digest}</p> : null}
            <div className="mt-6 flex gap-2">
                <Button onClick={() => unstable_retry()}>
                    <RefreshCw aria-hidden />
                    Try again
                </Button>
                <Link href="/events" className={buttonVariants({ variant: "secondary" })}>
                    Browse events
                </Link>
            </div>
        </div>
    );
}

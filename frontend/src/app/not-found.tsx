import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Wordmark } from "@/components/ui/logo";

export default function NotFound() {
    return (
        <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
            <Wordmark className="mb-10" />
            <p className="font-mono text-sm text-faint">404</p>
            <h1 className="mt-2 font-display text-3xl font-bold">No odds on this page</h1>
            <p className="mt-2 text-muted">The link may be old, or the market or event was removed.</p>
            <div className="mt-6 flex gap-2">
                <Link href="/events" className={buttonVariants()}>
                    Browse events
                </Link>
                <Link href="/" className={buttonVariants({ variant: "secondary" })}>
                    Home
                </Link>
            </div>
        </main>
    );
}

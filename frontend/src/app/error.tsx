"use client";

export default function GlobalError({
    error,
}: {
    error: Error & { digest?: string };
}) {
    return (
        <div className="rounded-2xl border border-rose-600/40 bg-rose-900/20 p-6">
            <h2 className="text-xl font-semibold text-rose-300">
                Something went wrong
            </h2>
            <p className="mt-2 text-sm text-rose-200">{error.message}</p>
        </div>
    );
}

import { LoadingAnnouncement, Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
    return (
        <div className="mx-auto max-w-3xl space-y-3">
            <LoadingAnnouncement label="Loading leaderboard" />
            <Skeleton className="mb-6 h-10 w-56" />
            {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full rounded-xl" />
            ))}
        </div>
    );
}

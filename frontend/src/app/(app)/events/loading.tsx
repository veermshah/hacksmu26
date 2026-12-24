import { LoadingAnnouncement, Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
    return (
        <div className="space-y-4">
            <LoadingAnnouncement label="Loading events" />
            <Skeleton className="h-10 w-48" />
            <Skeleton className="h-12 w-full max-w-lg rounded-xl" />
            <div className="grid gap-3 pt-6 md:grid-cols-2">
                {Array.from({ length: 4 }).map((_, i) => (
                    <Skeleton key={i} className="h-20 rounded-card" />
                ))}
            </div>
        </div>
    );
}

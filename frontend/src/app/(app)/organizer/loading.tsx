import { LoadingAnnouncement, Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
    return (
        <div className="space-y-6">
            <LoadingAnnouncement label="Loading organizer dashboard" />
            <Skeleton className="h-10 w-48" />
            <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
                <Skeleton className="h-44 rounded-card" />
                <Skeleton className="h-44 rounded-card" />
            </div>
            {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-20 w-full rounded-2xl" />
            ))}
        </div>
    );
}

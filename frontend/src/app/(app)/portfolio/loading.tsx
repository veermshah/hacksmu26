import { LoadingAnnouncement, Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
    return (
        <div className="space-y-6">
            <LoadingAnnouncement label="Loading portfolio" />
            <Skeleton className="h-10 w-44" />
            <Skeleton className="h-28 w-full rounded-card" />
            <Skeleton className="h-11 w-56 rounded-2xl" />
            {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-[74px] w-full rounded-2xl" />
            ))}
        </div>
    );
}

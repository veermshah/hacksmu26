import { LoadingAnnouncement, Skeleton, SkeletonCard } from "@/components/ui/skeleton";

export default function Loading() {
    return (
        <div>
            <LoadingAnnouncement label="Loading markets" />
            <Skeleton className="mb-2 h-5 w-40" />
            <Skeleton className="mb-8 h-10 w-72" />
            <Skeleton className="mb-6 h-11 w-80 rounded-2xl" />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 6 }).map((_, i) => (
                    <SkeletonCard key={i} />
                ))}
            </div>
        </div>
    );
}

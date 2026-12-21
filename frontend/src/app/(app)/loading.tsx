import { LoadingAnnouncement, Skeleton, SkeletonCard } from "@/components/ui/skeleton";

export default function Loading() {
    return (
        <div className="space-y-6">
            <LoadingAnnouncement />
            <Skeleton className="h-10 w-2/3 max-w-md" />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <SkeletonCard />
                <SkeletonCard />
                <SkeletonCard />
            </div>
        </div>
    );
}

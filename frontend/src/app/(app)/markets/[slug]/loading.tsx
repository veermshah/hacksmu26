import { LoadingAnnouncement, Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
    return (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
            <LoadingAnnouncement label="Loading market" />
            <div className="space-y-6">
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-10 w-full max-w-xl" />
                <div className="flex gap-8">
                    <Skeleton className="h-12 w-20" />
                    <Skeleton className="h-12 w-20" />
                    <Skeleton className="h-12 w-20" />
                </div>
                <Skeleton className="h-64 w-full rounded-card" />
                <Skeleton className="h-16 w-full rounded-2xl" />
                <Skeleton className="h-16 w-full rounded-2xl" />
            </div>
            <Skeleton className="hidden h-[480px] rounded-card lg:block" />
        </div>
    );
}

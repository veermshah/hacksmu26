import { Badge, LiveDot } from "@/components/ui/badge";
import { isPastClose } from "@/components/ui/format";
import type { MarketStatus } from "@/types/app";

export function MarketStatusBadge({
    status,
    closeTime,
    winnerLabel,
}: {
    status: MarketStatus;
    closeTime: string;
    winnerLabel?: string | null;
}) {
    if (status === "resolved") {
        return <Badge tone="accent">{winnerLabel ? `Resolved: ${winnerLabel}` : "Resolved"}</Badge>;
    }
    if (status === "closed" || isPastClose(closeTime)) {
        return <Badge tone="warn">Awaiting result</Badge>;
    }
    return (
        <Badge tone="yes">
            <LiveDot />
            Live
        </Badge>
    );
}

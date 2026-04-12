import { MarketStatus } from "@/types/domain";
import { Badge } from "@/components/ui/badge";

const styles: Record<MarketStatus, string> = {
    upcoming: "border-sky-500/40 text-sky-300",
    active: "border-emerald-500/40 text-emerald-300",
    closed: "border-amber-500/40 text-amber-300",
    resolved: "border-violet-500/40 text-violet-300",
};

export function StatusBadge({ status }: { status: MarketStatus }) {
    return <Badge className={styles[status]}>{status.toUpperCase()}</Badge>;
}

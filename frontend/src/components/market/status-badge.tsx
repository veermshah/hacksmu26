import { MarketStatus } from "@/types/domain";
import { Badge } from "@/components/ui/badge";

const styles: Record<MarketStatus, string> = {
    draft: "border-slate-500/40 text-slate-300",
    pending_attestation: "border-orange-500/40 text-orange-300",
    upcoming: "border-sky-500/40 text-sky-300",
    active: "border-emerald-500/40 text-emerald-300",
    closed: "border-amber-500/40 text-amber-300",
    resolved: "border-violet-500/40 text-violet-300",
    cancelled: "border-rose-500/40 text-rose-300",
};

export function StatusBadge({ status }: { status: MarketStatus }) {
    return <Badge className={styles[status]}>{status.toUpperCase()}</Badge>;
}

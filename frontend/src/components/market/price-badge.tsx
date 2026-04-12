import { Badge } from "@/components/ui/badge";
import { formatPercent } from "@/lib/format";

export function PriceBadge({ price }: { price: number }) {
    return (
        <Badge className="border-cyan-500/40 text-cyan-300">
            {formatPercent(price)}
        </Badge>
    );
}

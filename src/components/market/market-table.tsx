import Link from "next/link";
import { Market, MarketOutcome } from "@/types/domain";
import { Table, TableBody, TableHead, Td, Th, Tr } from "@/components/ui/table";
import { StatusBadge } from "@/components/market/status-badge";
import { formatDateTime } from "@/lib/format";

interface MarketTableProps {
    markets: Market[];
    outcomes: MarketOutcome[];
}

export function MarketTable({ markets, outcomes }: MarketTableProps) {
    return (
        <div className="overflow-x-auto rounded-2xl border border-slate-800">
            <Table>
                <TableHead>
                    <Tr>
                        <Th>Market</Th>
                        <Th>Status</Th>
                        <Th>Close Time</Th>
                        <Th>Total Volume</Th>
                    </Tr>
                </TableHead>
                <TableBody>
                    {markets.map((market) => {
                        const totalVolume = outcomes
                            .filter(
                                (outcome) => outcome.market_id === market.id,
                            )
                            .reduce((sum, outcome) => sum + outcome.volume, 0);

                        return (
                            <Tr key={market.id}>
                                <Td>
                                    <Link
                                        href={`/markets/${market.slug}`}
                                        className="font-medium text-cyan-300"
                                    >
                                        {market.title}
                                    </Link>
                                </Td>
                                <Td>
                                    <StatusBadge status={market.status} />
                                </Td>
                                <Td>{formatDateTime(market.close_time)}</Td>
                                <Td>{totalVolume.toFixed(0)}</Td>
                            </Tr>
                        );
                    })}
                </TableBody>
            </Table>
        </div>
    );
}

import { LeaderboardRow } from "@/types/domain";
import { shortWallet } from "@/lib/utils";
import { formatCredits } from "@/lib/format";
import { Table, TableBody, TableHead, Td, Th, Tr } from "@/components/ui/table";

export function LeaderboardTable({ rows }: { rows: LeaderboardRow[] }) {
    return (
        <div className="overflow-x-auto rounded-2xl border border-slate-800">
            <Table>
                <TableHead>
                    <Tr>
                        <Th>#</Th>
                        <Th>User</Th>
                        <Th>Wallet</Th>
                        <Th>Total Returns</Th>
                        <Th>Markets</Th>
                    </Tr>
                </TableHead>
                <TableBody>
                    {rows.map((row, index) => (
                        <Tr key={row.user_id}>
                            <Td>{index + 1}</Td>
                            <Td className="font-medium">{row.username}</Td>
                            <Td>{shortWallet(row.wallet_address)}</Td>
                            <Td>{formatCredits(row.total_returns)}</Td>
                            <Td>{row.markets_participated}</Td>
                        </Tr>
                    ))}
                </TableBody>
            </Table>
        </div>
    );
}

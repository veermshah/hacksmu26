import { LeaderboardTable } from "@/components/leaderboard/leaderboard-table";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { getLeaderboard } from "@/services/markets.service";

export default async function LeaderboardPage() {
    const rows = await getLeaderboard();

    return (
        <div className="space-y-6">
            <Card>
                <CardTitle>Top Predictors</CardTitle>
                <CardDescription className="mt-1">
                    Ranked by total returns and number of markets participated.
                </CardDescription>
            </Card>
            <LeaderboardTable rows={rows} />
        </div>
    );
}

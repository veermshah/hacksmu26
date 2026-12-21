import { connection } from "next/server";
import type { Metadata } from "next";
import { getLeaderboard } from "@/data/leaderboard";
import { PageHeader } from "@/components/ui/page-header";
import { LeaderboardTable } from "@/components/leaderboard/leaderboard-table";
import { getViewer } from "@/components/session/server-viewer";

export const metadata: Metadata = { title: "Leaderboard" };

export default async function LeaderboardPage() {
    await connection();
    const [rows, viewer] = await Promise.all([getLeaderboard({}), getViewer()]);
    return (
        <div className="mx-auto max-w-3xl">
            <PageHeader title="Leaderboard" description="Top players across every event, ranked by credit balance." />
            <LeaderboardTable rows={rows} viewerWallet={viewer?.wallet ?? null} />
        </div>
    );
}

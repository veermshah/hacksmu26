import { Card, CardTitle } from "@/components/ui/card";
import { MarketActivityFeed } from "@/components/market/market-activity-feed";
import { getActivity } from "@/services/markets.service";

export default async function ActivityPage() {
    const events = await getActivity();

    return (
        <div className="space-y-6">
            <Card>
                <CardTitle>Recent Trades & Resolutions</CardTitle>
            </Card>
            <MarketActivityFeed events={events} />
        </div>
    );
}

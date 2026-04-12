import { NextRequest, NextResponse } from "next/server";
import { getConversationStatus } from "@/lib/server/elevenlabs";
import {
    getShareMarketCallRecord,
    patchShareMarketCallRecord,
} from "@/lib/server/share-market-call-store";
import { ShareMarketCallStatusResponse } from "@/types/share-market-call";

export async function GET(request: NextRequest) {
    const conversationId = request.nextUrl.searchParams.get("conversationId")?.trim();

    if (!conversationId) {
        return NextResponse.json<ShareMarketCallStatusResponse>(
            {
                success: false,
                completed: false,
                status: "initiated",
                transcriptReady: false,
                message: "conversationId is required.",
            },
            { status: 400 },
        );
    }

    const record = getShareMarketCallRecord(conversationId);

    const providerStatus = await getConversationStatus(conversationId);

    if (!providerStatus.ok) {
        return NextResponse.json<ShareMarketCallStatusResponse>({
            success: true,
            completed: record?.completed ?? false,
            status: record?.status ?? "initiated",
            transcriptReady: record?.transcriptReady ?? false,
            message:
                "Call is still processing. Provider status endpoint is not ready or unavailable.",
        });
    }

    if (record) {
        patchShareMarketCallRecord(conversationId, {
            status: providerStatus.statusLabel,
            completed: providerStatus.completed,
            transcriptReady: providerStatus.transcriptReady || record.transcriptReady,
            providerResponse: providerStatus.data,
        });
    }

    return NextResponse.json<ShareMarketCallStatusResponse>({
        success: true,
        completed: providerStatus.completed,
        status: providerStatus.statusLabel,
        transcriptReady: providerStatus.transcriptReady || (record?.transcriptReady ?? false),
        message: providerStatus.completed
            ? "Call completed. Transcript should be available soon."
            : "Call in progress.",
    });
}

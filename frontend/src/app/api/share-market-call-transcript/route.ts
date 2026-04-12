import { NextRequest, NextResponse } from "next/server";
import { getConversationTranscript } from "@/lib/server/elevenlabs";
import {
    getShareMarketCallRecord,
    patchShareMarketCallRecord,
} from "@/lib/server/share-market-call-store";
import { ShareMarketCallTranscriptResponse } from "@/types/share-market-call";

export async function GET(request: NextRequest) {
    const conversationId = request.nextUrl.searchParams.get("conversationId")?.trim();

    if (!conversationId) {
        return NextResponse.json<ShareMarketCallTranscriptResponse>(
            {
                success: false,
                ready: false,
                transcript: [],
                transcriptText: "",
                message: "conversationId is required.",
            },
            { status: 400 },
        );
    }

    const record = getShareMarketCallRecord(conversationId);

    const providerTranscript = await getConversationTranscript(conversationId);

    if (!providerTranscript.ok) {
        return NextResponse.json<ShareMarketCallTranscriptResponse>({
            success: true,
            ready: record?.transcriptReady ?? false,
            transcript: record?.transcript ?? [],
            transcriptText: record?.transcriptText ?? "",
            message:
                "Transcript not available yet. Keep polling or wire a webhook callback for faster updates.",
        });
    }

    // For production, a webhook can update transcript status in real-time and avoid polling.
    // Polling is implemented first for hackathon simplicity.
    if (record) {
        patchShareMarketCallRecord(conversationId, {
            transcriptReady: providerTranscript.ready,
            transcript: providerTranscript.transcript,
            transcriptText: providerTranscript.transcriptText,
            completed: providerTranscript.ready ? true : record.completed,
            status: providerTranscript.ready ? "completed" : record.status,
            providerResponse: providerTranscript.data,
        });
    }

    return NextResponse.json<ShareMarketCallTranscriptResponse>({
        success: true,
        ready: providerTranscript.ready,
        transcript: providerTranscript.transcript,
        transcriptText: providerTranscript.transcriptText,
        message: providerTranscript.ready
            ? "Transcript fetched successfully."
            : "Transcript not available yet.",
    });
}

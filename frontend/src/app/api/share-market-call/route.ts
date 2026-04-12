import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { parseShareMarketCallRequest } from "@/lib/share-market-call/validation";
import { startOutboundMarketCall } from "@/lib/server/elevenlabs";
import { upsertShareMarketCallRecord } from "@/lib/server/share-market-call-store";
import { ShareMarketCallStartResponse } from "@/types/share-market-call";

export async function POST(request: Request) {
    try {
        const body = await request.json();
        const parsed = parseShareMarketCallRequest(body);

        if (!parsed.success) {
            return NextResponse.json<ShareMarketCallStartResponse>(
                {
                    success: false,
                    message:
                        parsed.error.issues[0]?.message ??
                        "Invalid request payload for share market call.",
                },
                { status: 400 },
            );
        }

        if (!process.env.ELEVENLABS_API_KEY) {
            return NextResponse.json<ShareMarketCallStartResponse>(
                {
                    success: false,
                    message:
                        "Share-by-call is not configured yet. Missing ELEVENLABS_API_KEY.",
                },
                { status: 500 },
            );
        }

        const result = await startOutboundMarketCall(parsed.data);

        if (!result.ok) {
            console.error("ElevenLabs outbound call failed", {
                status: result.status,
                message: result.message,
                // Keep provider payload internal-only to avoid leaking details.
                hasProviderPayload: Boolean(result.data),
            });

            return NextResponse.json<ShareMarketCallStartResponse>(
                {
                    success: false,
                    message:
                        "Unable to start the call right now. Please try again in a moment.",
                },
                { status: 502 },
            );
        }

        const trackingId = result.conversationId ?? result.callSid ?? result.providerCallId ?? randomUUID();

        upsertShareMarketCallRecord(trackingId, {
            phoneNumber: parsed.data.phoneNumber,
            market: parsed.data.market,
            status: "initiated",
            completed: false,
            transcriptReady: false,
            providerResponse: result.data,
        });

        return NextResponse.json<ShareMarketCallStartResponse>({
            success: true,
            message: "Call started. We will fetch the transcript once the call is complete.",
            conversationId: trackingId,
            callSid: result.callSid,
            providerCallId: result.providerCallId,
        });
    } catch (error) {
        console.error("Share market call route crashed", {
            message: error instanceof Error ? error.message : "Unknown error",
        });

        return NextResponse.json<ShareMarketCallStartResponse>(
            {
                success: false,
                message: "Unexpected server error while starting the call.",
            },
            { status: 500 },
        );
    }
}

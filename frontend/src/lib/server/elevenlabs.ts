import { MarketShareContext, TranscriptSegment } from "@/types/share-market-call";

type MaybeRecord = Record<string, unknown>;

export type OutboundCallResult = {
    ok: boolean;
    status: number;
    message: string;
    data?: MaybeRecord;
    conversationId?: string;
    callSid?: string;
    providerCallId?: string;
};

export type ConversationStatusResult = {
    ok: boolean;
    status: number;
    completed: boolean;
    statusLabel: string;
    transcriptReady: boolean;
    data?: MaybeRecord;
};

export type ConversationTranscriptResult = {
    ok: boolean;
    status: number;
    ready: boolean;
    transcript: TranscriptSegment[];
    transcriptText: string;
    data?: MaybeRecord;
};

const ELEVENLABS_API_BASE = "https://api.elevenlabs.io";

function getApiKey() {
    return process.env.ELEVENLABS_API_KEY?.trim() ?? "";
}

function safeJsonParse(value: string) {
    try {
        return JSON.parse(value) as MaybeRecord;
    } catch {
        return null;
    }
}

function pickIdentifier(data: MaybeRecord | undefined, keys: string[]) {
    if (!data) {
        return undefined;
    }

    for (const key of keys) {
        const value = data[key];
        if (typeof value === "string" && value.trim()) {
            return value;
        }
    }

    return undefined;
}

function extractStatusLabel(data: MaybeRecord | undefined) {
    if (!data) {
        return "initiated";
    }

    const candidates = [
        data.status,
        data.call_status,
        data.conversation_status,
        data.state,
    ];

    const label = candidates.find((value) => typeof value === "string");
    return (label as string | undefined)?.toLowerCase() ?? "initiated";
}

function isCompletedStatus(statusLabel: string) {
    return ["completed", "finished", "ended", "done", "success"].includes(
        statusLabel.toLowerCase(),
    );
}

function isFailedStatus(statusLabel: string) {
    return ["failed", "error", "cancelled", "no_answer", "busy"].includes(
        statusLabel.toLowerCase(),
    );
}

function normalizeTranscriptFromData(data: MaybeRecord | undefined): {
    transcript: TranscriptSegment[];
    transcriptText: string;
} {
    if (!data) {
        return { transcript: [], transcriptText: "" };
    }

    const transcriptTextCandidates = [
        data.transcript_text,
        data.full_transcript,
        data.text,
        data.transcript,
    ];

    for (const candidate of transcriptTextCandidates) {
        if (typeof candidate === "string" && candidate.trim()) {
            return {
                transcript: [{ speaker: "Call", text: candidate.trim() }],
                transcriptText: candidate.trim(),
            };
        }
    }

    const listCandidates = [
        data.transcript,
        data.messages,
        data.turns,
        data.utterances,
        (data.conversation as MaybeRecord | undefined)?.messages,
        (data.conversation as MaybeRecord | undefined)?.transcript,
    ];

    for (const candidate of listCandidates) {
        if (!Array.isArray(candidate)) {
            continue;
        }

        const transcript = candidate
            .map((entry) => {
                if (!entry || typeof entry !== "object") {
                    return null;
                }

                const row = entry as MaybeRecord;
                const textCandidate =
                    row.text ?? row.content ?? row.message ?? row.transcript;

                if (typeof textCandidate !== "string" || !textCandidate.trim()) {
                    return null;
                }

                const speakerCandidate =
                    row.speaker ?? row.role ?? row.source ?? row.from;
                const timestampCandidate =
                    row.timestamp ?? row.time ?? row.created_at ?? row.createdAt;

                return {
                    speaker:
                        typeof speakerCandidate === "string"
                            ? speakerCandidate
                            : undefined,
                    text: textCandidate.trim(),
                    timestamp:
                        typeof timestampCandidate === "string"
                            ? timestampCandidate
                            : undefined,
                } satisfies TranscriptSegment;
            })
            .filter((entry): entry is TranscriptSegment => Boolean(entry));

        if (transcript.length > 0) {
            return {
                transcript,
                transcriptText: transcript.map((item) => item.text).join("\n"),
            };
        }
    }

    return { transcript: [], transcriptText: "" };
}

async function elevenLabsFetch(url: string, init?: RequestInit) {
    const apiKey = getApiKey();
    if (!apiKey) {
        return {
            ok: false,
            status: 500,
            message: "ELEVENLABS_API_KEY is missing.",
            data: undefined,
        };
    }

    const response = await fetch(url, {
        ...init,
        headers: {
            "Content-Type": "application/json",
            "xi-api-key": apiKey,
            ...(init?.headers ?? {}),
        },
        cache: "no-store",
    });

    const rawText = await response.text();
    const parsed = safeJsonParse(rawText);

    return {
        ok: response.ok,
        status: response.status,
        message:
            (parsed?.message as string | undefined) ??
            (response.ok ? "ok" : rawText || "Request failed."),
        data: parsed ?? undefined,
    };
}

function buildMarketPitchPrompt(market: MarketShareContext) {
    return [
        "You are calling to share a HackOdds prediction market.",
        `Market title: ${market.title}`,
        market.description ? `Description: ${market.description}` : "",
        market.category ? `Category: ${market.category}` : "",
        market.odds ? `Current odds: ${market.odds}` : "",
        market.endTime ? `Market end time: ${market.endTime}` : "",
        market.url ? `Invite link: ${market.url}` : "",
        "Keep it brief, upbeat, and inviting. Explain why the market is interesting and ask the listener to check it out on HackOdds.",
    ]
        .filter(Boolean)
        .join("\n");
}

export async function startOutboundMarketCall(args: {
    phoneNumber: string;
    market: MarketShareContext;
}) {
    const url = `${ELEVENLABS_API_BASE}/v1/convai/twilio/outbound-call`;

    const richPayload: MaybeRecord = {
        agent_id: "agent_5301kp0pjk2tesy963h3pcmqxdsj",
        agent_phone_number_id: "phnum_4501kp0qw56pfp08nqsvfr09fqpm",
        to_number: args.phoneNumber,
        // Market-specific agent context injection.
        // If your agent supports dynamic variables, these values can be used in prompts.
        conversation_initiation_client_data: {
            dynamic_variables: {
                market_id: args.market.marketId,
                market_title: args.market.title,
                market_description: args.market.description ?? "",
                market_category: args.market.category ?? "",
                market_end_time: args.market.endTime ?? "",
                market_odds: args.market.odds ?? "",
                market_url: args.market.url ?? "",
            },
            prompt: buildMarketPitchPrompt(args.market),
            metadata: {
                source: "hackodds-share-market-call",
                market_id: args.market.marketId,
            },
        },
    };

    const minimalPayload: MaybeRecord = {
        agent_id: "agent_5301kp0pjk2tesy963h3pcmqxdsj",
        agent_phone_number_id: "phnum_4501kp0qw56pfp08nqsvfr09fqpm",
        to_number: args.phoneNumber,
    };

    let result = await elevenLabsFetch(url, {
        method: "POST",
        body: JSON.stringify(richPayload),
    });

    // If ConvAI account does not support advanced fields, retry with required minimal body.
    if (!result.ok && [400, 404, 422].includes(result.status)) {
        result = await elevenLabsFetch(url, {
            method: "POST",
            body: JSON.stringify(minimalPayload),
        });
    }

    const conversationId = pickIdentifier(result.data, [
        "conversation_id",
        "conversationId",
        "id",
    ]);
    const callSid = pickIdentifier(result.data, ["call_sid", "callSid", "sid"]);
    const providerCallId = pickIdentifier(result.data, ["call_id", "callId"]);

    return {
        ok: result.ok,
        status: result.status,
        message: result.message,
        data: result.data,
        conversationId,
        callSid,
        providerCallId,
    } satisfies OutboundCallResult;
}

async function fetchFirstSuccessful(urls: string[]) {
    let lastFailure: {
        status: number;
        message: string;
        data?: MaybeRecord;
    } = {
        status: 404,
        message: "No supported endpoint returned success.",
    };

    for (const url of urls) {
        const result = await elevenLabsFetch(url);
        if (result.ok) {
            return result;
        }
        lastFailure = {
            status: result.status,
            message: result.message,
            data: result.data,
        };

        // Do not keep trying if auth is wrong or key is missing.
        if (result.status === 401 || result.status === 403 || result.status === 500) {
            break;
        }
    }

    return {
        ok: false,
        status: lastFailure.status,
        message: lastFailure.message,
        data: lastFailure.data,
    };
}

export async function getConversationStatus(conversationId: string) {
    const customTemplate = process.env.ELEVENLABS_STATUS_URL_TEMPLATE;
    const statusUrls = [
        customTemplate?.replace("{conversationId}", encodeURIComponent(conversationId)),
        `${ELEVENLABS_API_BASE}/v1/convai/conversations/${encodeURIComponent(conversationId)}`,
        `${ELEVENLABS_API_BASE}/v1/convai/conversations/${encodeURIComponent(conversationId)}/status`,
    ].filter((value): value is string => Boolean(value));

    const result = await fetchFirstSuccessful(statusUrls);
    if (!result.ok) {
        return {
            ok: false,
            status: result.status,
            completed: false,
            statusLabel: "initiated",
            transcriptReady: false,
            data: result.data,
        } satisfies ConversationStatusResult;
    }

    const statusLabel = extractStatusLabel(result.data);
    const { transcript } = normalizeTranscriptFromData(result.data);

    return {
        ok: true,
        status: result.status,
        completed: isCompletedStatus(statusLabel),
        statusLabel: isFailedStatus(statusLabel) ? "failed" : statusLabel,
        transcriptReady: transcript.length > 0,
        data: result.data,
    } satisfies ConversationStatusResult;
}

export async function getConversationTranscript(conversationId: string) {
    const customTemplate = process.env.ELEVENLABS_TRANSCRIPT_URL_TEMPLATE;
    const transcriptUrls = [
        customTemplate?.replace("{conversationId}", encodeURIComponent(conversationId)),
        `${ELEVENLABS_API_BASE}/v1/convai/conversations/${encodeURIComponent(conversationId)}/transcript`,
        `${ELEVENLABS_API_BASE}/v1/convai/conversations/${encodeURIComponent(conversationId)}`,
    ].filter((value): value is string => Boolean(value));

    const result = await fetchFirstSuccessful(transcriptUrls);

    if (!result.ok) {
        return {
            ok: false,
            status: result.status,
            ready: false,
            transcript: [],
            transcriptText: "",
            data: result.data,
        } satisfies ConversationTranscriptResult;
    }

    const normalized = normalizeTranscriptFromData(result.data);

    return {
        ok: true,
        status: result.status,
        ready: normalized.transcript.length > 0,
        transcript: normalized.transcript,
        transcriptText: normalized.transcriptText,
        data: result.data,
    } satisfies ConversationTranscriptResult;
}

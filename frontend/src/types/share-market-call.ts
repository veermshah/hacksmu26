export type MarketShareContext = {
    marketId: string;
    title: string;
    description?: string;
    category?: string;
    endTime?: string;
    odds?: string;
    url?: string;
};

export type ShareMarketCallRequest = {
    phoneNumber: string;
    market: MarketShareContext;
};

export type ShareMarketCallStartResponse = {
    success: boolean;
    message: string;
    conversationId?: string;
    callSid?: string;
    providerCallId?: string;
};

export type ShareMarketCallStatus = "initiated" | "ringing" | "in_progress" | "completed" | "failed";

export type ShareMarketCallStatusResponse = {
    success: boolean;
    completed: boolean;
    status: ShareMarketCallStatus | string;
    transcriptReady: boolean;
    message?: string;
};

export type TranscriptSegment = {
    speaker?: string;
    text: string;
    timestamp?: string;
};

export type ShareMarketCallTranscriptResponse = {
    success: boolean;
    ready: boolean;
    transcript: TranscriptSegment[];
    transcriptText: string;
    message?: string;
};

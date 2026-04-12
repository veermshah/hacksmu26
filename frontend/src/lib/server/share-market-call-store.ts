import { MarketShareContext, TranscriptSegment } from "@/types/share-market-call";

export type ShareMarketCallRecord = {
    id: string;
    phoneNumber: string;
    market: MarketShareContext;
    status: string;
    completed: boolean;
    transcriptReady: boolean;
    transcript: TranscriptSegment[];
    transcriptText: string;
    providerResponse?: unknown;
    createdAt: string;
    updatedAt: string;
};

const records = new Map<string, ShareMarketCallRecord>();

export function upsertShareMarketCallRecord(
    id: string,
    update: Partial<ShareMarketCallRecord> &
        Pick<ShareMarketCallRecord, "phoneNumber" | "market">,
) {
    const existing = records.get(id);
    const now = new Date().toISOString();

    const record: ShareMarketCallRecord = {
        id,
        phoneNumber: update.phoneNumber,
        market: update.market,
        status: update.status ?? existing?.status ?? "initiated",
        completed: update.completed ?? existing?.completed ?? false,
        transcriptReady: update.transcriptReady ?? existing?.transcriptReady ?? false,
        transcript: update.transcript ?? existing?.transcript ?? [],
        transcriptText: update.transcriptText ?? existing?.transcriptText ?? "",
        providerResponse: update.providerResponse ?? existing?.providerResponse,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
    };

    records.set(id, record);
    return record;
}

export function patchShareMarketCallRecord(
    id: string,
    update: Partial<Omit<ShareMarketCallRecord, "id" | "createdAt">>,
) {
    const existing = records.get(id);
    if (!existing) {
        return null;
    }

    const patched: ShareMarketCallRecord = {
        ...existing,
        ...update,
        id,
        createdAt: existing.createdAt,
        updatedAt: new Date().toISOString(),
    };

    records.set(id, patched);
    return patched;
}

export function getShareMarketCallRecord(id: string) {
    return records.get(id) ?? null;
}

export interface OnchainMarketPayload {
    localMarketId: string;
    title: string;
    outcomes: string[];
    closeTimeIso: string;
}

export interface OnchainSyncResult {
    onchainMarketId: string | null;
    syncedAt: string;
}

export interface SettlementHookPayload {
    marketId: string;
    winningOutcomeId: string | null;
}

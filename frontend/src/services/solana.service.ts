import {
    OnchainMarketPayload,
    OnchainSyncResult,
    SettlementHookPayload,
} from "@/types/solana";

export async function createOnchainMarket(
    payload: OnchainMarketPayload,
): Promise<OnchainSyncResult> {
    void payload;
    // TODO: Replace with program client call once on-chain program is deployed.
    return {
        onchainMarketId: null,
        syncedAt: new Date().toISOString(),
    };
}

export async function syncMarketFromChain(
    onchainMarketId: string,
): Promise<OnchainSyncResult> {
    void onchainMarketId;
    // TODO: Read market account and mirror latest state into Supabase.
    return {
        onchainMarketId: null,
        syncedAt: new Date().toISOString(),
    };
}

export async function recordTransactionSignature(
    signature: string,
): Promise<void> {
    void signature;
    // TODO: Persist confirmed Solana signature and link it to trades.
}

export async function settleResolvedMarketOnchain(
    payload: SettlementHookPayload,
): Promise<void> {
    void payload;
    // TODO: Trigger on-chain settlement once markets are resolved in app.
}

export async function mintUserCreditsIfNeeded(userId: string): Promise<void> {
    void userId;
    // TODO: Add optional faucet/mint sync when tokenized credits are introduced.
}

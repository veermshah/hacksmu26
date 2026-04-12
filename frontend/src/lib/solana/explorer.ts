const EXPLORER_BASE = "https://explorer.solana.com";
const CLUSTER = process.env.NEXT_PUBLIC_SOLANA_NETWORK ?? "mainnet-beta";

function clusterParam(): string {
    if (CLUSTER === "mainnet-beta") return "";
    return `?cluster=${CLUSTER}`;
}

export function explorerTxUrl(signature: string): string {
    return `${EXPLORER_BASE}/tx/${signature}${clusterParam()}`;
}

export function explorerAccountUrl(address: string): string {
    return `${EXPLORER_BASE}/address/${address}${clusterParam()}`;
}

export function explorerMintUrl(mint: string): string {
    return `${EXPLORER_BASE}/address/${mint}${clusterParam()}`;
}

export function explorerProgramUrl(programId: string): string {
    return `${EXPLORER_BASE}/address/${programId}${clusterParam()}`;
}

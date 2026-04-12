import { getSolanaNetwork } from "./connection";

const BASE = "https://explorer.solana.com";

function clusterParam(): string {
  return `cluster=${getSolanaNetwork()}`;
}

export function explorerTxUrl(signature: string): string {
  return `${BASE}/tx/${signature}?${clusterParam()}`;
}

export function explorerAccountUrl(address: string): string {
  return `${BASE}/address/${address}?${clusterParam()}`;
}

export function explorerMintUrl(mint: string): string {
  return `${BASE}/address/${mint}?${clusterParam()}`;
}

/** Programs are accounts on Solana — semantically named alias for explorerAccountUrl. */
export function explorerProgramUrl(programId: string): string {
  return `${BASE}/address/${programId}?${clusterParam()}`;
}

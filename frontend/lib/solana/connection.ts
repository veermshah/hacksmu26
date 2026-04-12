import { Connection, clusterApiUrl } from "@solana/web3.js";

export const DEVNET = "devnet" as const;

export function getSolanaNetwork(): "devnet" {
  const configured = process.env.NEXT_PUBLIC_SOLANA_NETWORK?.toLowerCase();
  if (!configured || configured === DEVNET) {
    return DEVNET;
  }

  throw new Error("HackOdds frontend only supports devnet. Set NEXT_PUBLIC_SOLANA_NETWORK=devnet.");
}

export function getSolanaRpcUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SOLANA_RPC_URL;
  return configured && configured.length > 0 ? configured : clusterApiUrl(DEVNET);
}

export function createSolanaConnection(): Connection {
  getSolanaNetwork();
  return new Connection(getSolanaRpcUrl(), "confirmed");
}

import { Connection, clusterApiUrl } from "@solana/web3.js";

export const DEVNET = "devnet" as const;

/** HackOdds runs on devnet only (play money). */
export function getSolanaNetwork(): "devnet" {
  const configured = process.env.NEXT_PUBLIC_SOLANA_NETWORK?.toLowerCase();
  if (!configured || configured === DEVNET) return DEVNET;
  throw new Error("HackOdds only supports devnet. Set NEXT_PUBLIC_SOLANA_NETWORK=devnet.");
}

/**
 * RPC endpoint. On the server SOLANA_RPC_URL (private, may carry an API key) wins;
 * the browser uses NEXT_PUBLIC_SOLANA_RPC_URL, then the public devnet endpoint.
 */
export function getSolanaRpcUrl(): string {
  if (typeof window === "undefined" && process.env.SOLANA_RPC_URL) return process.env.SOLANA_RPC_URL;
  const configured = process.env.NEXT_PUBLIC_SOLANA_RPC_URL;
  return configured && configured.length > 0 ? configured : clusterApiUrl(DEVNET);
}

let cached: Connection | null = null;

export function createSolanaConnection(): Connection {
  getSolanaNetwork();
  if (!cached) cached = new Connection(getSolanaRpcUrl(), "confirmed");
  return cached;
}

import { Connection, clusterApiUrl } from "@solana/web3.js";

export const DEVNET = "devnet" as const;

/** Path of the same-origin JSON-RPC proxy (src/app/api/rpc/route.ts). */
export const RPC_PROXY_PATH = "/api/rpc";

/** HackOdds runs on devnet only (play money). */
export function getSolanaNetwork(): "devnet" {
  const configured = process.env.NEXT_PUBLIC_SOLANA_NETWORK?.toLowerCase();
  if (!configured || configured === DEVNET) return DEVNET;
  throw new Error("HackOdds only supports devnet. Set NEXT_PUBLIC_SOLANA_NETWORK=devnet.");
}

function isProxySetting(value: string | undefined): boolean {
  const v = value?.trim().toLowerCase() ?? "";
  return v === "" || v === "proxy";
}

/**
 * The browser's RPC endpoint. NEXT_PUBLIC_SOLANA_RPC_URL unset (or the literal "proxy") means
 * the same-origin proxy at /api/rpc; otherwise that URL is used directly.
 */
export function resolveBrowserRpcUrl(configured: string | undefined, origin: string | null): string {
  if (!isProxySetting(configured)) return configured!.trim();
  return origin ? `${origin}${RPC_PROXY_PATH}` : clusterApiUrl(DEVNET);
}

/** Server-side RPC: SOLANA_RPC_URL (private, may carry an API key), else a real public URL, else devnet. */
export function getServerRpcUrl(): string {
  const server = process.env.SOLANA_RPC_URL?.trim();
  if (server) return server;
  const configured = process.env.NEXT_PUBLIC_SOLANA_RPC_URL;
  return isProxySetting(configured) ? clusterApiUrl(DEVNET) : configured!.trim();
}

/** RPC endpoint for the current runtime (server code never goes through the proxy). */
export function getSolanaRpcUrl(): string {
  if (typeof window === "undefined") return getServerRpcUrl();
  return resolveBrowserRpcUrl(process.env.NEXT_PUBLIC_SOLANA_RPC_URL, window.location.origin);
}

/** True in the browser when RPC goes through /api/rpc (no websocket subscriptions there). */
export function isUsingRpcProxy(): boolean {
  return typeof window !== "undefined" && isProxySetting(process.env.NEXT_PUBLIC_SOLANA_RPC_URL);
}

let cached: Connection | null = null;

export function createSolanaConnection(): Connection {
  getSolanaNetwork();
  if (!cached) cached = new Connection(getSolanaRpcUrl(), "confirmed");
  return cached;
}

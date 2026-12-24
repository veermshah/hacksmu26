import { getServerRpcUrl, getSolanaNetwork } from "../../../../lib/solana/connection";
import { getRateLimiter } from "@/lib/server/rate-limit";
import { handleRpcProxy } from "@/lib/server/rpc-proxy";

export const maxDuration = 20;

/**
 * Same-origin Solana JSON-RPC proxy for the browser (see src/lib/server/rpc-proxy.ts for the
 * method allowlist, body limit and per-IP rate limit). Forwards to SOLANA_RPC_URL, or public
 * devnet when that is unset. Websocket subscriptions can't go through it; the browser polls.
 */
export async function POST(request: Request) {
  try {
    getSolanaNetwork();
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "RPC proxy is devnet only." } }, { status: 503 });
  }
  return handleRpcProxy(request, { upstreamUrl: getServerRpcUrl(), limiter: getRateLimiter() });
}

import { LIMITS, type BucketConfig, type RateLimiter } from "./rate-limit";
import { clientIp } from "./request";

/**
 * Same-origin JSON-RPC passthrough for the browser (POST /api/rpc). The browser talks to
 * this route instead of a public RPC so the server's SOLANA_RPC_URL (which may carry an API
 * key) is used without exposing it, and so headless clients behind strict networks work.
 *
 * Only the methods the browser client actually calls are forwarded:
 * - submit.ts (unsponsored send): sendTransaction, getSignatureStatuses, getBlockHeight
 * - wallet adapters / Privy wallet UI: getLatestBlockhash, isBlockhashValid, getFeeForMessage,
 *   simulateTransaction, getAccountInfo, getMultipleAccounts, getBalance,
 *   getMinimumBalanceForRentExemption, getGenesisHash, getVersion (cluster detection)
 * Expensive scans (getProgramAccounts, getSignaturesForAddress, ...) and requestAirdrop are not
 * forwarded; server code reads those directly.
 */
export const RPC_ALLOWED_METHODS: ReadonlySet<string> = new Set([
  "getAccountInfo",
  "getBalance",
  "getBlockHeight",
  "getFeeForMessage",
  "getGenesisHash",
  "getLatestBlockhash",
  "getMinimumBalanceForRentExemption",
  "getMultipleAccounts",
  "getSignatureStatuses",
  "getVersion",
  "isBlockhashValid",
  "sendTransaction",
  "simulateTransaction",
]);

/** Largest request body forwarded (a max-size transaction is ~1.7 KB base64). */
export const RPC_MAX_BODY_BYTES = 32_768;
/** Most calls in one JSON-RPC batch. */
export const RPC_MAX_BATCH = 10;
/** Per-IP bucket; each call in a batch costs one token. */
export const RPC_IP_LIMIT: BucketConfig = LIMITS.rpcIp;
const UPSTREAM_TIMEOUT_MS = 15_000;

type JsonRpcId = string | number | null;

interface JsonRpcCall {
  jsonrpc: "2.0";
  id?: JsonRpcId;
  method: string;
  params?: unknown[] | Record<string, unknown>;
}

export type RpcPayloadCheck = { ok: true; cost: number } | { ok: false; error: string; code: number; id: JsonRpcId; status: number };

function isCall(value: unknown): value is JsonRpcCall {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  if (v.jsonrpc !== "2.0" || typeof v.method !== "string") return false;
  if (v.id !== undefined && v.id !== null && typeof v.id !== "string" && typeof v.id !== "number") return false;
  if (v.params !== undefined && (typeof v.params !== "object" || v.params === null)) return false;
  return true;
}

function idOf(value: unknown): JsonRpcId {
  const id = value && typeof value === "object" ? (value as { id?: unknown }).id : null;
  return typeof id === "string" || typeof id === "number" ? id : null;
}

/** Checks shape, batch size and the method allowlist. */
export function validateRpcPayload(payload: unknown): RpcPayloadCheck {
  const calls = Array.isArray(payload) ? payload : [payload];
  if (calls.length === 0) return { ok: false, error: "Empty batch.", code: -32600, id: null, status: 400 };
  if (calls.length > RPC_MAX_BATCH) {
    return { ok: false, error: `Batches are limited to ${RPC_MAX_BATCH} calls.`, code: -32600, id: null, status: 400 };
  }
  for (const call of calls) {
    if (!isCall(call)) return { ok: false, error: "Invalid JSON-RPC request.", code: -32600, id: idOf(call), status: 400 };
    if (!RPC_ALLOWED_METHODS.has(call.method)) {
      return {
        ok: false,
        error: `Method ${call.method.slice(0, 64)} is not available through this proxy.`,
        code: -32601,
        id: call.id ?? null,
        status: 403,
      };
    }
  }
  return { ok: true, cost: calls.length };
}

function rpcError(status: number, code: number, message: string, id: JsonRpcId = null, headers: HeadersInit = {}) {
  return Response.json(
    { jsonrpc: "2.0", id, error: { code, message } },
    { status, headers: { "Cache-Control": "no-store", ...headers } },
  );
}

export interface RpcProxyDeps {
  upstreamUrl: string;
  limiter: RateLimiter;
  limit?: BucketConfig;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export async function handleRpcProxy(request: Request, deps: RpcProxyDeps): Promise<Response> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/json")) return rpcError(415, -32600, "Expected application/json.");

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > RPC_MAX_BODY_BYTES) return rpcError(413, -32600, "Request too large.");
  const text = await request.text();
  if (new TextEncoder().encode(text).length > RPC_MAX_BODY_BYTES) return rpcError(413, -32600, "Request too large.");

  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    return rpcError(400, -32700, "Parse error.");
  }

  const check = validateRpcPayload(payload);
  if (!check.ok) return rpcError(check.status, check.code, check.error, check.id);

  const taken = await deps.limiter.take(`rpc:ip:${clientIp(request.headers)}`, deps.limit ?? RPC_IP_LIMIT, check.cost);
  if (!taken.allowed) {
    const retryAfter = Number.isFinite(taken.retryAfterSeconds) ? Math.max(1, taken.retryAfterSeconds) : 60;
    return rpcError(429, -32005, "Too many requests. Slow down a little.", idOf(payload), { "Retry-After": String(retryAfter) });
  }

  const doFetch = deps.fetch ?? fetch;
  let upstream: Response;
  try {
    upstream = await doFetch(deps.upstreamUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: text,
      signal: AbortSignal.timeout(deps.timeoutMs ?? UPSTREAM_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    // Don't echo the error: it can contain the upstream URL (and its API key).
    console.error("[rpc-proxy] upstream unreachable:", error instanceof Error ? error.name : "error");
    return rpcError(502, -32603, "Solana RPC is unreachable. Try again.", idOf(payload));
  }

  const body = await upstream.text();
  return new Response(body, {
    status: upstream.status,
    headers: {
      "Content-Type": upstream.headers.get("content-type") ?? "application/json",
      "Cache-Control": "no-store",
    },
  });
}

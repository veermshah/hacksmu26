import { describe, expect, it, vi } from "vitest";
import { MemoryRateLimiter } from "../rate-limit";
import {
  RPC_ALLOWED_METHODS,
  RPC_MAX_BATCH,
  RPC_MAX_BODY_BYTES,
  handleRpcProxy,
  validateRpcPayload,
  type RpcProxyDeps,
} from "../rpc-proxy";

const UPSTREAM = "https://rpc.example.test/?api-key=secret";

function rpcRequest(body: unknown, init: { ip?: string; contentType?: string; raw?: string } = {}) {
  return new Request("https://hackodds.test/api/rpc", {
    method: "POST",
    headers: {
      "content-type": init.contentType ?? "application/json",
      "x-forwarded-for": init.ip ?? "203.0.113.7",
    },
    body: init.raw ?? JSON.stringify(body),
  });
}

function call(method: string, id: number | string = 1, params: unknown[] = []) {
  return { jsonrpc: "2.0", id, method, params };
}

function deps(overrides: Partial<RpcProxyDeps> = {}): RpcProxyDeps & { fetch: ReturnType<typeof vi.fn> } {
  const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
    const payload = JSON.parse(String(init.body));
    const answer = (p: { id: unknown }) => ({ jsonrpc: "2.0", id: p.id, result: { ok: true } });
    return Response.json(Array.isArray(payload) ? payload.map(answer) : answer(payload));
  });
  return {
    upstreamUrl: UPSTREAM,
    limiter: new MemoryRateLimiter(100, () => 0),
    limit: { capacity: 5, refillPerSecond: 0 },
    fetch: fetchMock,
    ...overrides,
  } as RpcProxyDeps & { fetch: ReturnType<typeof vi.fn> };
}

describe("rpc proxy: allowlist", () => {
  it("allows exactly the methods the browser client uses", () => {
    expect([...RPC_ALLOWED_METHODS].sort()).toEqual(
      [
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
      ].sort(),
    );
  });

  it("accepts a single allowed call", () => {
    expect(validateRpcPayload(call("getLatestBlockhash"))).toEqual({ ok: true, cost: 1 });
  });

  it("rejects methods off the list", () => {
    for (const method of ["getProgramAccounts", "requestAirdrop", "getTransaction", "getSignaturesForAddress", "minimumLedgerSlot", "__proto__"]) {
      const result = validateRpcPayload(call(method));
      expect(result.ok).toBe(false);
    }
  });

  it("rejects malformed JSON-RPC", () => {
    for (const payload of [null, 42, "x", {}, { jsonrpc: "1.0", id: 1, method: "getBalance" }, { jsonrpc: "2.0", id: 1 }, { jsonrpc: "2.0", id: 1, method: 7 }, { jsonrpc: "2.0", id: 1, method: "getBalance", params: "nope" }]) {
      expect(validateRpcPayload(payload).ok).toBe(false);
    }
  });

  it("accepts batches up to the limit, all allowed, and charges per call", () => {
    const batch = Array.from({ length: RPC_MAX_BATCH }, (_, i) => call("getSignatureStatuses", i));
    expect(validateRpcPayload(batch)).toEqual({ ok: true, cost: RPC_MAX_BATCH });
    expect(validateRpcPayload([...batch, call("getBalance", 99)]).ok).toBe(false);
    expect(validateRpcPayload([]).ok).toBe(false);
    expect(validateRpcPayload([call("getBalance", 1), call("getProgramAccounts", 2)]).ok).toBe(false);
  });
});

describe("rpc proxy: handler", () => {
  it("forwards an allowed call to the server RPC and returns its answer", async () => {
    const d = deps();
    const res = await handleRpcProxy(rpcRequest(call("getBalance", 3, ["11111111111111111111111111111111"])), d);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ jsonrpc: "2.0", id: 3, result: { ok: true } });
    expect(d.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = d.fetch.mock.calls[0];
    expect(url).toBe(UPSTREAM);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual(call("getBalance", 3, ["11111111111111111111111111111111"]));
    // The upstream URL (which may carry an API key) never leaks into the response.
    expect(JSON.stringify(Object.fromEntries(res.headers))).not.toContain("secret");
  });

  it("forwards batches", async () => {
    const d = deps();
    const res = await handleRpcProxy(rpcRequest([call("getBlockHeight", 1), call("getSignatureStatuses", 2, [["sig"]])]), d);
    expect(res.status).toBe(200);
    expect(await res.json()).toHaveLength(2);
  });

  it("returns 403 with a JSON-RPC error for a method off the list and never calls upstream", async () => {
    const d = deps();
    const res = await handleRpcProxy(rpcRequest(call("getProgramAccounts", 9)), d);
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json).toMatchObject({ jsonrpc: "2.0", id: 9, error: { code: -32601 } });
    expect(json.error.message).toContain("getProgramAccounts");
    expect(d.fetch).not.toHaveBeenCalled();
  });

  it("rejects non-JSON content types and bad JSON", async () => {
    const d = deps();
    expect((await handleRpcProxy(rpcRequest(call("getBalance"), { contentType: "text/plain" }), d)).status).toBe(415);
    expect((await handleRpcProxy(rpcRequest(null, { raw: "{not json" }), d)).status).toBe(400);
    expect(d.fetch).not.toHaveBeenCalled();
  });

  it("rejects bodies over the size limit", async () => {
    const d = deps();
    const big = call("getMultipleAccounts", 1, [["x".repeat(RPC_MAX_BODY_BYTES)]]);
    const res = await handleRpcProxy(rpcRequest(big), d);
    expect(res.status).toBe(413);
    expect(d.fetch).not.toHaveBeenCalled();
  });

  it("rate limits per IP, counting each call in a batch", async () => {
    const d = deps({ limit: { capacity: 3, refillPerSecond: 0 } });
    expect((await handleRpcProxy(rpcRequest([call("getBlockHeight", 1), call("getBlockHeight", 2)]), d)).status).toBe(200);
    expect((await handleRpcProxy(rpcRequest(call("getBlockHeight")), d)).status).toBe(200);
    const limited = await handleRpcProxy(rpcRequest(call("getBlockHeight")), d);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeTruthy();
    expect(await limited.json()).toMatchObject({ error: { code: -32005 } });
    // Another IP has its own bucket.
    expect((await handleRpcProxy(rpcRequest(call("getBlockHeight"), { ip: "198.51.100.1" }), d)).status).toBe(200);
    expect(d.fetch).toHaveBeenCalledTimes(3);
  });

  it("does not spend rate-limit tokens on rejected payloads", async () => {
    const d = deps({ limit: { capacity: 1, refillPerSecond: 0 } });
    await handleRpcProxy(rpcRequest(call("getProgramAccounts")), d);
    expect((await handleRpcProxy(rpcRequest(call("getBalance")), d)).status).toBe(200);
  });

  it("passes upstream errors through and maps network failures to 502", async () => {
    const failing = deps({ fetch: vi.fn(async () => new Response("busy", { status: 503 })) as never });
    const res = await handleRpcProxy(rpcRequest(call("getBalance")), failing);
    expect(res.status).toBe(503);

    const down = deps({
      fetch: vi.fn(async () => {
        throw new Error("ECONNREFUSED " + UPSTREAM);
      }) as never,
    });
    const res2 = await handleRpcProxy(rpcRequest(call("getBalance", 4)), down);
    expect(res2.status).toBe(502);
    const body = await res2.text();
    expect(body).not.toContain("secret");
    expect(JSON.parse(body)).toMatchObject({ id: 4, error: { code: -32603 } });
  });
});

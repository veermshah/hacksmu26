import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminSupabaseClient } from "../../supabase/server";

/** Token bucket: `capacity` tokens, refilled continuously at `refillPerSecond`. */
export interface BucketConfig {
  capacity: number;
  refillPerSecond: number;
}

export interface BucketState {
  tokens: number;
  updatedAtMs: number;
}

export interface TakeResult {
  allowed: boolean;
  remaining: number;
  /** Seconds until one token is available again (0 when allowed). */
  retryAfterSeconds: number;
}

/** Pure bucket math (shared by the memory limiter and mirrored by the SQL function). */
export function takeFromBucket(
  state: BucketState | undefined,
  config: BucketConfig,
  nowMs: number,
  cost = 1,
): { state: BucketState; result: TakeResult } {
  const elapsed = state ? Math.max(0, nowMs - state.updatedAtMs) / 1000 : 0;
  const current = state ? Math.min(config.capacity, state.tokens + elapsed * config.refillPerSecond) : config.capacity;
  if (current >= cost) {
    const tokens = current - cost;
    return {
      state: { tokens, updatedAtMs: nowMs },
      result: { allowed: true, remaining: Math.floor(tokens), retryAfterSeconds: 0 },
    };
  }
  const missing = cost - current;
  return {
    state: { tokens: current, updatedAtMs: nowMs },
    result: {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: config.refillPerSecond > 0 ? Math.ceil(missing / config.refillPerSecond) : Infinity,
    },
  };
}

export interface RateLimiter {
  take(key: string, config: BucketConfig, cost?: number): Promise<TakeResult>;
}

export class MemoryRateLimiter implements RateLimiter {
  private readonly buckets = new Map<string, BucketState>();
  constructor(private readonly maxKeys = 50_000, private readonly now: () => number = Date.now) {}

  async take(key: string, config: BucketConfig, cost = 1) {
    const { state, result } = takeFromBucket(this.buckets.get(key), config, this.now(), cost);
    this.buckets.delete(key); // re-insert to keep Map order ~ LRU
    this.buckets.set(key, state);
    if (this.buckets.size > this.maxKeys) {
      const oldest = this.buckets.keys().next().value;
      if (oldest) this.buckets.delete(oldest);
    }
    return result;
  }
}

/** Uses the `take_rate_limit_token` SQL function (row-locked) from the prod-v2 migration. */
export class SupabaseRateLimiter implements RateLimiter {
  constructor(private readonly client: SupabaseClient, private readonly fallback: RateLimiter) {}

  async take(key: string, config: BucketConfig, cost = 1): Promise<TakeResult> {
    const { data, error } = await this.client.rpc("take_rate_limit_token", {
      p_key: key,
      p_capacity: config.capacity,
      p_refill_per_sec: config.refillPerSecond,
      p_cost: cost,
    });
    if (error || !data) {
      console.warn("[rate-limit] Supabase limiter unavailable, using memory:", error?.message);
      return this.fallback.take(key, config, cost);
    }
    const row = (Array.isArray(data) ? data[0] : data) as { allowed: boolean; tokens: number };
    const remaining = Math.max(0, Math.floor(Number(row.tokens)));
    return {
      allowed: Boolean(row.allowed),
      remaining,
      retryAfterSeconds: row.allowed ? 0 : Math.ceil((cost - Number(row.tokens)) / config.refillPerSecond),
    };
  }
}

const memoryLimiter = new MemoryRateLimiter();

export function getRateLimiter(): RateLimiter {
  const admin = createAdminSupabaseClient();
  return admin ? new SupabaseRateLimiter(admin, memoryLimiter) : memoryLimiter;
}

export const LIMITS = {
  /** SIWS nonces per IP. */
  authNonceIp: { capacity: 20, refillPerSecond: 20 / 60 },
  /** Sponsored transactions per wallet session. */
  sponsorSession: { capacity: 30, refillPerSecond: 30 / 60 },
  /** Sponsored transactions per IP (covers many wallets behind one IP, e.g. venue wifi). */
  sponsorIp: { capacity: 120, refillPerSecond: 120 / 60 },
  /** Browser JSON-RPC calls through /api/rpc per IP (each call in a batch costs one). */
  rpcIp: { capacity: 300, refillPerSecond: 300 / 60 },
  /** Gemini drafts per organizer. */
  geminiWallet: { capacity: 10, refillPerSecond: 10 / 3600 },
} satisfies Record<string, BucketConfig>;

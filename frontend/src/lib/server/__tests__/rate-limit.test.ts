import { describe, expect, it } from "vitest";
import { MemoryRateLimiter, takeFromBucket } from "../rate-limit";

const cfg = { capacity: 3, refillPerSecond: 1 };

describe("token bucket", () => {
  it("starts full and drains", () => {
    let state;
    const results = [];
    for (let i = 0; i < 4; i++) {
      const r = takeFromBucket(state, cfg, 0);
      state = r.state;
      results.push(r.result.allowed);
    }
    expect(results).toEqual([true, true, true, false]);
  });

  it("refills over time, capped at capacity", () => {
    let { state } = takeFromBucket(undefined, cfg, 0, 3);
    expect(takeFromBucket(state, cfg, 500).result.allowed).toBe(false);
    const later = takeFromBucket(state, cfg, 1000);
    expect(later.result.allowed).toBe(true);
    ({ state } = takeFromBucket(state, cfg, 100_000, 0));
    expect(state.tokens).toBe(3);
  });

  it("reports retry-after", () => {
    const { state } = takeFromBucket(undefined, { capacity: 1, refillPerSecond: 0.5 }, 0);
    expect(takeFromBucket(state, { capacity: 1, refillPerSecond: 0.5 }, 0).result.retryAfterSeconds).toBe(2);
  });

  it("memory limiter keeps keys separate", async () => {
    let now = 0;
    const limiter = new MemoryRateLimiter(100, () => now);
    for (let i = 0; i < 3; i++) expect((await limiter.take("a", cfg)).allowed).toBe(true);
    expect((await limiter.take("a", cfg)).allowed).toBe(false);
    expect((await limiter.take("b", cfg)).allowed).toBe(true);
    now = 2000;
    expect((await limiter.take("a", cfg)).allowed).toBe(true);
  });

  it("memory limiter evicts beyond maxKeys", async () => {
    const limiter = new MemoryRateLimiter(2, () => 0);
    await limiter.take("a", cfg, 3);
    await limiter.take("b", cfg);
    await limiter.take("c", cfg);
    // "a" was evicted, so it starts full again
    expect((await limiter.take("a", cfg, 3)).allowed).toBe(true);
  });
});

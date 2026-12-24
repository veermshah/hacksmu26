import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { refreshWithin, retryWhileNotIndexed } from "../cache-refresh";

describe("refreshWithin", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("waits for a cache write that finishes in time", async () => {
    const defer = vi.fn();
    const task = vi.fn(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));
    const outcome = refreshWithin(task, { timeoutMs: 1_000, defer });
    await vi.advanceTimersByTimeAsync(100);
    await expect(outcome).resolves.toBe("fresh");
    expect(task).toHaveBeenCalledTimes(1);
    expect(defer).not.toHaveBeenCalled();
  });

  it("hands a slow cache write to defer instead of holding the response", async () => {
    let finished = false;
    const deferred: (() => Promise<unknown>)[] = [];
    const task = () =>
      new Promise<void>((resolve) =>
        setTimeout(() => {
          finished = true;
          resolve();
        }, 5_000),
      );
    const outcome = refreshWithin(task, { timeoutMs: 1_000, defer: (fn) => deferred.push(fn) });
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(outcome).resolves.toBe("deferred");
    expect(finished).toBe(false);
    // The deferred callback waits for the same in-flight write; it does not start a second one.
    expect(deferred).toHaveLength(1);
    const tail = deferred[0]();
    await vi.advanceTimersByTimeAsync(4_000);
    await tail;
    expect(finished).toBe(true);
  });

  it("reports a failed cache write without throwing", async () => {
    const onError = vi.fn();
    const outcome = await refreshWithin(() => Promise.reject(new Error("db down")), { timeoutMs: 1_000, defer: vi.fn(), onError });
    expect(outcome).toBe("failed");
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "db down" }));
  });

  it("treats a synchronous throw as a failed write", async () => {
    const outcome = await refreshWithin(
      () => {
        throw new Error("boom");
      },
      { timeoutMs: 1_000, defer: vi.fn(), onError: () => undefined },
    );
    expect(outcome).toBe("failed");
  });
});

describe("retryWhileNotIndexed", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("retries while the RPC node has not seen the transaction yet", async () => {
    const ingest = vi
      .fn()
      .mockResolvedValueOnce({ skipped: "Transaction not found yet." })
      .mockResolvedValueOnce({ trades: 1, accounts: 3 });
    const result = retryWhileNotIndexed(ingest, { attempts: 3, delayMs: 500 });
    await vi.advanceTimersByTimeAsync(500);
    await expect(result).resolves.toEqual({ trades: 1, accounts: 3 });
    expect(ingest).toHaveBeenCalledTimes(2);
  });

  it("does not retry other skips (e.g. no Supabase)", async () => {
    const ingest = vi.fn().mockResolvedValue({ skipped: "Supabase service role is not configured." });
    await expect(retryWhileNotIndexed(ingest, { attempts: 3, delayMs: 500 })).resolves.toEqual({
      skipped: "Supabase service role is not configured.",
    });
    expect(ingest).toHaveBeenCalledTimes(1);
  });

  it("gives up after the last attempt", async () => {
    const ingest = vi.fn().mockResolvedValue({ skipped: "Transaction not found yet." });
    const result = retryWhileNotIndexed(ingest, { attempts: 3, delayMs: 500 });
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(result).resolves.toEqual({ skipped: "Transaction not found yet." });
    expect(ingest).toHaveBeenCalledTimes(3);
  });
});

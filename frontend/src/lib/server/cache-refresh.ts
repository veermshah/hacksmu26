/**
 * Read-cache refresh after a sponsored transaction.
 *
 * The client calls router.refresh() as soon as /api/tx/sponsor answers, and server pages
 * read markets, odds and positions from the Supabase cache. If the cache write ran only in
 * after(), that refresh raced the write and the user saw stale data until a manual reload.
 *
 * So the sponsor route waits for the cache write of the user's own transaction before it
 * answers, which makes the client's immediate refresh correct without any extra round
 * trip or polling on the client. The wait is bounded: if the cache is slow, the route
 * stops waiting after `timeoutMs`, hands the still-running write to `defer` (after()) so
 * it finishes once the response is sent, and the next refresh picks it up.
 */

export type CacheRefreshOutcome = "fresh" | "deferred" | "failed";

export interface RefreshWithinOptions {
  timeoutMs: number;
  /** Keeps the in-flight write alive after the response (next/server's after()). */
  defer: (fn: () => Promise<unknown>) => void;
  onError?: (error: unknown) => void;
}

export async function refreshWithin(task: () => Promise<unknown>, opts: RefreshWithinOptions): Promise<CacheRefreshOutcome> {
  const onError = opts.onError ?? ((error: unknown) => console.error("[cache-refresh]", error));
  let running: Promise<"fresh" | "failed">;
  try {
    running = task().then(
      () => "fresh" as const,
      (error: unknown) => {
        onError(error);
        return "failed" as const;
      },
    );
  } catch (error) {
    onError(error);
    return "failed";
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), opts.timeoutMs);
  });
  const first = await Promise.race([running, timedOut]);
  clearTimeout(timer);
  if (first !== "timeout") return first;
  opts.defer(() => running);
  return "deferred";
}

type IngestResult = { trades: number; accounts: number } | { skipped: string };

/**
 * Right after confirmation the RPC node can still answer getTransaction with null, which
 * ingestSignature reports as "Transaction not found yet." Retry that case a few times;
 * any other result (including other skips) is returned as is.
 */
export async function retryWhileNotIndexed(
  ingest: () => Promise<IngestResult>,
  opts: { attempts: number; delayMs: number },
): Promise<IngestResult> {
  let result = await ingest();
  for (let attempt = 1; attempt < opts.attempts; attempt++) {
    if (!("skipped" in result) || !/not found/i.test(result.skipped)) return result;
    await new Promise((resolve) => setTimeout(resolve, opts.delayMs));
    result = await ingest();
  }
  return result;
}

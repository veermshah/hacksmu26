/**
 * Transaction confirmation by polling getSignatureStatuses, for browsers whose RPC goes
 * through the same-origin proxy (/api/rpc), which can't carry websocket subscriptions.
 */

export interface PollingRpc {
  getSignatureStatuses(signatures: string[]): Promise<{
    value: Array<{ confirmationStatus?: string | null; err: unknown } | null>;
  }>;
  getBlockHeight(commitment?: "confirmed"): Promise<number>;
}

export interface PollOptions {
  intervalMs?: number;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Resolves with the transaction's error (null on success) once it is confirmed or finalized. */
export async function confirmSignatureByPolling(
  rpc: PollingRpc,
  signature: string,
  lastValidBlockHeight: number,
  { intervalMs = 1_000, timeoutMs = 90_000, sleep = defaultSleep, now = Date.now }: PollOptions = {},
): Promise<{ err: unknown }> {
  const started = now();
  for (;;) {
    const { value } = await rpc.getSignatureStatuses([signature]);
    const status = value[0];
    if (status && (status.confirmationStatus === "confirmed" || status.confirmationStatus === "finalized")) {
      return { err: status.err ?? null };
    }
    if (!status) {
      const height = await rpc.getBlockHeight("confirmed");
      if (height > lastValidBlockHeight) {
        // One last look: it may have landed between the two reads.
        const last = (await rpc.getSignatureStatuses([signature])).value[0];
        if (last && (last.confirmationStatus === "confirmed" || last.confirmationStatus === "finalized")) {
          return { err: last.err ?? null };
        }
        throw new Error("Transaction expired before it was confirmed. Try again.");
      }
    }
    if (now() - started >= timeoutMs) throw new Error("Timed out waiting for confirmation.");
    await sleep(intervalMs);
  }
}

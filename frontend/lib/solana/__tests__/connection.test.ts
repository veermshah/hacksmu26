import { describe, expect, it } from "vitest";
import { confirmSignatureByPolling, type PollingRpc } from "../confirm";
import { RPC_PROXY_PATH, resolveBrowserRpcUrl } from "../connection";

describe("browser RPC url", () => {
  const origin = "https://hackodds.test";

  it("defaults to the same-origin proxy when unset or set to 'proxy'", () => {
    expect(RPC_PROXY_PATH).toBe("/api/rpc");
    for (const configured of [undefined, "", "  ", "proxy", "PROXY"]) {
      expect(resolveBrowserRpcUrl(configured, origin)).toBe("https://hackodds.test/api/rpc");
    }
  });

  it("uses an explicit public RPC when one is configured", () => {
    expect(resolveBrowserRpcUrl("https://api.devnet.solana.com", origin)).toBe("https://api.devnet.solana.com");
  });

  it("falls back to public devnet when there is no origin to proxy through", () => {
    expect(resolveBrowserRpcUrl("proxy", null)).toBe("https://api.devnet.solana.com");
    expect(resolveBrowserRpcUrl(undefined, null)).toBe("https://api.devnet.solana.com");
  });
});

function fakeRpc(script: { statuses: Array<null | { confirmationStatus?: string; err: unknown }>; heights: number[] }) {
  let s = 0;
  let h = 0;
  const calls: string[] = [];
  const rpc: PollingRpc = {
    async getSignatureStatuses(signatures) {
      calls.push(`status:${signatures.join(",")}`);
      const value = script.statuses[Math.min(s++, script.statuses.length - 1)];
      return { value: [value as never] };
    },
    async getBlockHeight() {
      calls.push("height");
      return script.heights[Math.min(h++, script.heights.length - 1)];
    },
  };
  return { rpc, calls };
}

const noSleep = async () => undefined;

describe("confirmSignatureByPolling", () => {
  it("resolves once the signature reaches confirmed", async () => {
    const { rpc, calls } = fakeRpc({
      statuses: [null, { confirmationStatus: "processed", err: null }, { confirmationStatus: "confirmed", err: null }],
      heights: [10],
    });
    await expect(confirmSignatureByPolling(rpc, "sig1", 100, { sleep: noSleep })).resolves.toEqual({ err: null });
    expect(calls.filter((c) => c.startsWith("status"))).toHaveLength(3);
    expect(calls[0]).toBe("status:sig1");
  });

  it("accepts finalized and returns the on-chain error", async () => {
    const { rpc } = fakeRpc({ statuses: [{ confirmationStatus: "finalized", err: { InstructionError: [0, "Custom"] } }], heights: [1] });
    await expect(confirmSignatureByPolling(rpc, "sig", 100, { sleep: noSleep })).resolves.toEqual({
      err: { InstructionError: [0, "Custom"] },
    });
  });

  it("throws when the blockhash expires before confirmation", async () => {
    const { rpc } = fakeRpc({ statuses: [null], heights: [99, 100, 101] });
    await expect(confirmSignatureByPolling(rpc, "sig", 100, { sleep: noSleep })).rejects.toThrow(/expired/i);
  });

  it("gives up after the timeout", async () => {
    let now = 0;
    const { rpc } = fakeRpc({ statuses: [null], heights: [1] });
    await expect(
      confirmSignatureByPolling(rpc, "sig", 1_000, {
        sleep: async (ms) => {
          now += ms;
        },
        now: () => now,
        timeoutMs: 5_000,
      }),
    ).rejects.toThrow(/timed out/i);
  });
});

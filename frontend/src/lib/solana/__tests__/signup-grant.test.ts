import { describe, expect, it, vi } from "vitest";
import { claimSignupGrant, onePerKey, type RegisterBuildResult } from "../signup-grant";

const built: RegisterBuildResult = { ok: true, transaction: "dHg=", sponsored: true };

describe("claimSignupGrant", () => {
  it("signs and sends the sponsored register_user transaction", async () => {
    const send = vi.fn().mockResolvedValue("sig123");
    await expect(claimSignupGrant({ build: async () => built, send })).resolves.toEqual({ status: "registered", signature: "sig123" });
    expect(send).toHaveBeenCalledWith(built);
  });

  it("reports a wallet that is already registered without sending anything", async () => {
    const send = vi.fn();
    const result = await claimSignupGrant({
      build: async () => ({ ok: false, error: "Already registered.", reason: "already-registered" }),
      send,
    });
    expect(result).toEqual({ status: "already-registered" });
    expect(send).not.toHaveBeenCalled();
  });

  it("only sends a gasless transaction when sponsorship is required", async () => {
    const send = vi.fn();
    const result = await claimSignupGrant({
      build: async () => ({ ...built, sponsored: false }),
      send,
      requireSponsored: true,
    });
    expect(result).toEqual({ status: "not-sponsored" });
    expect(send).not.toHaveBeenCalled();
  });

  it("lets the wallet pay when sponsorship is off and not required", async () => {
    const send = vi.fn().mockResolvedValue("sig");
    await expect(claimSignupGrant({ build: async () => ({ ...built, sponsored: false }), send })).resolves.toEqual({
      status: "registered",
      signature: "sig",
    });
  });

  it("throws the server's error otherwise", async () => {
    await expect(
      claimSignupGrant({ build: async () => ({ ok: false, error: "Trading is not configured." }), send: vi.fn() }),
    ).rejects.toThrow("Trading is not configured.");
    await expect(
      claimSignupGrant({ build: async () => built, send: () => Promise.reject(new Error("rate limited (429)")) }),
    ).rejects.toThrow("rate limited (429)");
  });

  it("treats a lost race (the account already exists on chain) as already registered", async () => {
    const result = await claimSignupGrant({
      build: async () => built,
      send: () => Promise.reject(Object.assign(new Error("Transaction would fail."), { name: "TransactionError" })),
      isAlreadyRegisteredError: (e) => e instanceof Error && e.message === "Transaction would fail.",
    });
    expect(result).toEqual({ status: "already-registered" });
  });
});

describe("onePerKey", () => {
  it("shares one in-flight run per key and allows a new run after it settles", async () => {
    const run = onePerKey<string>();
    let resolveFirst!: (v: string) => void;
    const fn = vi.fn(() => new Promise<string>((r) => (resolveFirst = r)));
    const a = run("wallet-1", fn);
    const b = run("wallet-1", fn);
    expect(fn).toHaveBeenCalledTimes(1);
    resolveFirst("done");
    await expect(a).resolves.toBe("done");
    await expect(b).resolves.toBe("done");
    await run("wallet-1", async () => "again");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("keeps keys independent and clears a failed run", async () => {
    const run = onePerKey<string>();
    await expect(run("a", () => Promise.reject(new Error("nope")))).rejects.toThrow("nope");
    await expect(run("a", async () => "ok")).resolves.toBe("ok");
    await expect(run("b", async () => "b")).resolves.toBe("b");
  });
});

describe("looksAlreadyRegistered", () => {
  it("spots the system program's 'already in use' log from a sponsor rejection", async () => {
    const { looksAlreadyRegistered } = await import("../signup-grant");
    const error = Object.assign(new Error("Transaction would fail."), {
      details: { logs: ["Program 11111111111111111111111111111111 invoke [2]", "Allocate: account Address { address: X } already in use"] },
    });
    expect(looksAlreadyRegistered(error)).toBe(true);
    expect(looksAlreadyRegistered(Object.assign(new Error("x"), { details: { logs: ["Error Code: InsufficientBalance"] } }))).toBe(false);
    expect(looksAlreadyRegistered(new Error("plain"))).toBe(false);
    expect(looksAlreadyRegistered(null)).toBe(false);
  });
});

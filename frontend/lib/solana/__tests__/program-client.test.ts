import { Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { decodeMarket, decodePosition, decodeUserAccount } from "../accounts";
import { BorshWriter } from "../borsh";
import { ACCOUNT_DISCRIMINATOR, IX_DISCRIMINATOR, anchorDiscriminator, instructionNameFor } from "../discriminators";
import { buyIx, createMarketIx, registerUserIx, resolveMarketIx, sellIx } from "../instructions";
import { deriveMarketPda, derivePositionPda, deriveUserAccountPda, slugHash } from "../pdas";

const programId = Keypair.generate().publicKey;
const user = Keypair.generate().publicKey;
const sponsor = Keypair.generate().publicKey;

describe("discriminators", () => {
  it("match Anchor's sha256 prefix", () => {
    // Well-known Anchor value for `global:initialize`.
    expect([...anchorDiscriminator("global", "initialize")]).toEqual([175, 175, 109, 31, 13, 152, 155, 237]);
    expect(instructionNameFor(IX_DISCRIMINATOR.buy)).toBe("buy");
    expect(instructionNameFor(new Uint8Array(8))).toBeNull();
  });
});

describe("account decoding", () => {
  it("decodes a Market", () => {
    const creator = Keypair.generate().publicKey;
    const hash = slugHash("subs-300");
    const data = new BorshWriter()
      .bytes(ACCOUNT_DISCRIMINATOR.Market)
      .bytes(creator.toBytes())
      .fixed(hash, 32)
      .string("Will submissions pass 300?")
      .vec(["Yes", "No"], (w, s) => w.string(s))
      .u64(100_000_000n)
      .vec([5_000_000n, 0n], (w, v) => w.u64(v))
      .u64(74_000_000n)
      .u64(69_314_719n)
      .u64(2_600_000n)
      .i64(1_900_000_000n)
      .u8(2)
      .u8(1)
      .u8(0)
      .i64(1_800_000_000n)
      .u8(1)
      .i64(1_900_000_100n)
      .u8(254)
      .bytes(new Uint8Array(64)) // trailing space from Anchor's max allocation
      .toBytes();
    const m = decodeMarket(data);
    expect(m.creator.equals(creator)).toBe(true);
    expect(m.outcomeLabels).toEqual(["Yes", "No"]);
    expect(m.q).toEqual([5_000_000n, 0n]);
    expect(m.status).toBe("resolved");
    expect(m.winningOutcome).toBe(0);
    expect(m.resolvedAt).toBe(1_900_000_100n);
    expect(m.bump).toBe(254);
  });

  it("rejects the wrong discriminator", () => {
    const data = new BorshWriter().bytes(ACCOUNT_DISCRIMINATOR.Position).bytes(new Uint8Array(80)).toBytes();
    expect(() => decodeUserAccount(data)).toThrow();
  });

  it("decodes UserAccount and Position", () => {
    const authority = Keypair.generate().publicKey;
    const ua = decodeUserAccount(
      new BorshWriter()
        .bytes(ACCOUNT_DISCRIMINATOR.UserAccount)
        .bytes(authority.toBytes())
        .u64(1_000_000_000n)
        .u64(5n)
        .i64(-3n)
        .i64(1_700_000_000n)
        .u8(255)
        .toBytes(),
    );
    expect(ua.realizedPnl).toBe(-3n);
    const market = Keypair.generate().publicKey;
    const pos = decodePosition(
      new BorshWriter()
        .bytes(ACCOUNT_DISCRIMINATOR.Position)
        .bytes(market.toBytes())
        .bytes(authority.toBytes())
        .vec([1n, 2n, 3n], (w, v) => w.u64(v))
        .u64(9n)
        .bool(true)
        .u8(1)
        .toBytes(),
    );
    expect(pos.shares).toEqual([1n, 2n, 3n]);
    expect(pos.claimed).toBe(true);
  });
});

describe("instruction builders", () => {
  it("encode buy args and accounts with a separate payer", () => {
    const market = deriveMarketPda("subs-300", programId);
    const ix = buyIx({ programId, payer: sponsor, authority: user, market, outcome: 1, shares: 2_000_000n, maxCost: 1_500_000n });
    expect(ix.programId.equals(programId)).toBe(true);
    expect([...ix.data.subarray(0, 8)]).toEqual([...IX_DISCRIMINATOR.buy]);
    expect(ix.data[8]).toBe(1);
    expect(ix.data.readBigUInt64LE(9)).toBe(2_000_000n);
    expect(ix.data.readBigUInt64LE(17)).toBe(1_500_000n);
    const keys = ix.keys.map((k) => k.pubkey.toBase58());
    expect(keys).toContain(derivePositionPda(market, user, programId).toBase58());
    expect(keys).toContain(deriveUserAccountPda(user, programId).toBase58());
    const payerMeta = ix.keys.find((k) => k.pubkey.equals(sponsor))!;
    expect(payerMeta.isSigner && payerMeta.isWritable).toBe(true);
    const userMeta = ix.keys.find((k) => k.pubkey.equals(user))!;
    expect(userMeta.isSigner).toBe(true);
    expect(ix.keys.at(-1)!.pubkey.equals(SystemProgram.programId)).toBe(true);
  });

  it("encode sell, resolve and register", () => {
    const market = Keypair.generate().publicKey;
    expect(sellIx({ programId, payer: sponsor, authority: user, market, outcome: 0, shares: 1n, minProceeds: 0n }).data.length).toBe(25);
    expect(resolveMarketIx({ programId, payer: sponsor, authority: user, market, winningOutcome: 2 }).data[8]).toBe(2);
    expect(registerUserIx({ programId, payer: sponsor, authority: user }).data.length).toBe(8);
  });

  it("encode create_market and pass the program id for a missing organizer", () => {
    const ix = createMarketIx({
      programId,
      payer: sponsor,
      creator: user,
      slug: "subs-300",
      question: "Will submissions pass 300?",
      outcomeLabels: ["Yes", "No"],
      liquidityB: 100_000_000n,
      closeTime: 1_900_000_000n,
      asOrganizer: false,
    });
    expect([...ix.data.subarray(8, 40)]).toEqual([...slugHash("subs-300")]);
    expect(ix.keys.some((k) => k.pubkey.equals(programId))).toBe(true);
    expect(ix.keys.some((k) => k.pubkey.equals(deriveMarketPda("subs-300", programId)))).toBe(true);
    expect(() =>
      createMarketIx({
        programId, payer: sponsor, creator: user, slug: "x", question: "q", outcomeLabels: ["only"],
        liquidityB: 1n, closeTime: 1n, asOrganizer: true,
      }),
    ).toThrow();
  });

  it("derives distinct PDAs", () => {
    const a = derivePositionPda(new PublicKey(programId), user, programId);
    const b = derivePositionPda(new PublicKey(programId), sponsor, programId);
    expect(a.equals(b)).toBe(false);
  });
});

describe("events and transactions", () => {
  it("decodes Traded and Claimed from logs", async () => {
    const { EVENT_DISCRIMINATOR } = await import("../discriminators");
    const { eventsFromLogs } = await import("../events");
    const m = Keypair.generate().publicKey;
    const traded = new BorshWriter()
      .bytes(EVENT_DISCRIMINATOR.Traded).bytes(m.toBytes()).bytes(user.toBytes())
      .u8(1).u8(1).u64(5n).u64(3n).vec([1n, 2n], (w, v) => w.u64(v)).u64(9n).toBytes();
    const claimed = new BorshWriter()
      .bytes(EVENT_DISCRIMINATOR.Claimed).bytes(m.toBytes()).bytes(user.toBytes()).u8(0).u64(7n).toBytes();
    const logs = [
      "Program log: Instruction: Sell",
      `Program data: ${Buffer.from(traded).toString("base64")}`,
      `Program data: ${Buffer.from(claimed).toString("base64")}`,
      "Program data: AAAA",
    ];
    const events = eventsFromLogs(logs);
    expect(events.map((e) => e.kind)).toEqual(["traded", "claimed"]);
    expect(events[0]).toMatchObject({ side: "sell", shares: 5n, amount: 3n, qAfter: [1n, 2n], poolAfter: 9n });
    expect(events[1]).toMatchObject({ outcome: 0, payout: 7n });
  });

  it("prepends a 400k compute unit limit", async () => {
    const { assembleTransaction } = await import("../transactions");
    const market = Keypair.generate().publicKey;
    const ix = buyIx({ programId, payer: sponsor, authority: user, market, outcome: 0, shares: 1n, maxCost: 1n });
    const tx = assembleTransaction([ix], sponsor, "11111111111111111111111111111111", 1);
    expect(tx.instructions).toHaveLength(2);
    expect(tx.instructions[0].programId.toBase58()).toBe("ComputeBudget111111111111111111111111111111");
    expect(tx.instructions[0].data.readUInt32LE(1)).toBe(400_000);
  });
});

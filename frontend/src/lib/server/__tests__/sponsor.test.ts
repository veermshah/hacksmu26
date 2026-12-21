import {
  ComputeBudgetProgram,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionMessage,
  VersionedTransaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { buyIx, registerUserIx, setOrganizerIx } from "../../../../lib/solana/instructions";
import { checkSponsoredTransaction, isVersionedTransaction, loadFeePayer } from "../sponsor";
import bs58 from "bs58";

const programId = Keypair.generate().publicKey;
const sponsor = Keypair.generate();
const user = Keypair.generate();
const market = Keypair.generate().publicKey;
const blockhash = bs58.encode(new Uint8Array(32).fill(7));

function tx(ixs: TransactionInstruction[], signers: Keypair[] = [user], feePayer = sponsor.publicKey) {
  const t = new Transaction({ feePayer, recentBlockhash: blockhash });
  t.add(...ixs);
  if (signers.length) t.partialSign(...signers);
  return t;
}

const buy = (authority = user.publicKey, payer = sponsor.publicKey) =>
  buyIx({ programId, payer, authority, market, outcome: 0, shares: 1_000_000n, maxCost: 600_000n });

// Round-trip through the wire format like the route does.
const check = (t: Transaction, sessionWallet = user.publicKey) =>
  checkSponsoredTransaction(Transaction.from(t.serialize({ requireAllSignatures: false, verifySignatures: false })), {
    feePayer: sponsor.publicKey,
    programId,
    sessionWallet,
  });
const checkInMemory = (t: Transaction) =>
  checkSponsoredTransaction(t, { feePayer: sponsor.publicKey, programId, sessionWallet: user.publicKey });

describe("sponsor allowlist", () => {
  it("accepts a user-signed buy with the sponsor as payer", () => {
    expect(check(tx([buy()]))).toEqual({ ok: true, instructions: ["buy"], registersUser: false });
  });

  it("accepts register + buy and flags the registration", () => {
    const result = check(tx([registerUserIx({ programId, payer: sponsor.publicKey, authority: user.publicKey }), buy()]));
    expect(result).toEqual({ ok: true, instructions: ["register_user", "buy"], registersUser: true });
  });

  it("accepts small compute budget instructions", () => {
    const t = tx([ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1000 }), buy()]);
    expect(check(t).ok).toBe(true);
  });

  it("rejects a different fee payer", () => {
    const other = Keypair.generate();
    expect(check(tx([buy()], [user, other], other.publicKey)).ok).toBe(false);
  });

  it("rejects other programs (e.g. a SOL transfer from the sponsor)", () => {
    const transfer = SystemProgram.transfer({ fromPubkey: sponsor.publicKey, toPubkey: user.publicKey, lamports: 1_000_000 });
    expect(check(tx([transfer], [])).ok).toBe(false);
    expect(check(tx([buy(), transfer])).ok).toBe(false);
  });

  it("rejects admin instructions", () => {
    const ix = setOrganizerIx({ programId, payer: sponsor.publicKey, admin: user.publicKey, organizerAuthority: user.publicKey, active: true });
    const result = check(tx([ix]));
    expect(result.ok).toBe(false);
  });

  it("rejects an unknown discriminator for the program", () => {
    const ix = buy();
    ix.data = Buffer.from(new Uint8Array(ix.data.length));
    expect(check(tx([ix])).ok).toBe(false);
  });

  it("rejects instructions for someone other than the session wallet", () => {
    expect(check(tx([buy()]), Keypair.generate().publicKey).ok).toBe(false);
  });

  it("rejects the sponsor as authority or a payer other than the sponsor", () => {
    expect(check(tx([buy(sponsor.publicKey)], [])).ok).toBe(false);
    expect(check(tx([buy(user.publicKey, user.publicKey)])).ok).toBe(false);
  });

  it("rejects missing or invalid user signatures", () => {
    expect(check(tx([buy()], []))).toEqual({ ok: false, error: "Transaction is missing your signature." });
    expect(checkInMemory(tx([buy()], []))).toEqual({ ok: false, error: "Transaction is missing your signature." });
    const t = tx([buy()]);
    t.instructions[0].data[8] = 1; // tamper after signing
    expect(check(t)).toEqual({ ok: false, error: "Invalid signature." });
  });

  it("rejects a transaction already signed by the sponsor", () => {
    expect(check(tx([buy()], [user, sponsor])).ok).toBe(false);
  });

  it("rejects extra signers", () => {
    const extra = Keypair.generate();
    const ix = buy();
    ix.keys.push({ pubkey: extra.publicKey, isSigner: true, isWritable: false });
    expect(check(tx([ix], [user, extra])).ok).toBe(false);
  });

  it("rejects expensive priority fees and too many instructions", () => {
    expect(check(tx([ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 10_000_000 }), buy()])).ok).toBe(false);
    expect(check(tx([buy(), buy(), buy(), buy(), buy()])).ok).toBe(false);
  });
});

describe("transaction format", () => {
  it("detects versioned transactions", () => {
    const legacy = tx([buy()]).serialize({ requireAllSignatures: false });
    expect(isVersionedTransaction(legacy)).toBe(false);
    const msg = new TransactionMessage({ payerKey: sponsor.publicKey, recentBlockhash: blockhash, instructions: [buy()] }).compileToV0Message();
    expect(isVersionedTransaction(new VersionedTransaction(msg).serialize())).toBe(true);
  });

  it("loads the fee payer from base58 or a JSON array", () => {
    const kp = Keypair.generate();
    expect(loadFeePayer(bs58.encode(kp.secretKey))?.publicKey.equals(kp.publicKey)).toBe(true);
    expect(loadFeePayer(JSON.stringify([...kp.secretKey]))?.publicKey.equals(kp.publicKey)).toBe(true);
    expect(loadFeePayer("nope")).toBeNull();
    expect(loadFeePayer(undefined)).toBeNull();
    expect(new PublicKey(kp.publicKey).equals(kp.publicKey)).toBe(true);
  });
});

describe("sponsor allowlist with the generated IDL layouts", () => {
  it("accepts sell, claim, close and resolve where the payer is a read-only signer", async () => {
    const { sellIx, claimIx, closeMarketIx, resolveMarketIx } = await import("../../../../lib/solana/instructions");
    const base = { programId, payer: sponsor.publicKey, authority: user.publicKey, market };
    for (const ix of [
      sellIx({ ...base, outcome: 1, shares: 1n, minProceeds: 0n }),
      claimIx(base),
      closeMarketIx(base),
      resolveMarketIx({ ...base, winningOutcome: 0 }),
    ]) {
      expect(check(tx([ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }), ix])).ok).toBe(true);
    }
  });

  it("rejects a compute limit above 400k", () => {
    expect(check(tx([ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }), buy()])).ok).toBe(false);
  });
});

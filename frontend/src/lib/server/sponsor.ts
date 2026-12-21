import {
  Keypair,
  PublicKey,
  Transaction,
  VersionedTransaction,
  type Connection,
  type TransactionInstruction,
} from "@solana/web3.js";
import bs58 from "bs58";
import { instructionNameFor, type InstructionName } from "../../../lib/solana/discriminators";
import { accountLayout, AUTHORITY_ACCOUNT, type BuildableInstruction } from "../../../lib/solana/instructions";
import { COMPUTE_BUDGET_PROGRAM_ID } from "../../../lib/solana/program-id";

/**
 * Gasless sponsorship: the server is fee payer and rent payer for a short allowlist of
 * hack_odds instructions. Admin instructions (initialize_config, set_organizer) are never
 * sponsored. Organizer instructions are allowed because the program gates them on-chain
 * and simulation runs before anything is sent.
 */
export const SPONSORED_INSTRUCTIONS: readonly BuildableInstruction[] = [
  "register_user",
  "buy",
  "sell",
  "claim",
  "create_market",
  "close_market",
  "resolve_market",
];

export const MAX_INSTRUCTIONS = 4;
export const MAX_COMPUTE_UNITS = 400_000;
/** Micro-lamports per CU; keeps a malicious priority fee from draining the sponsor. */
export const MAX_COMPUTE_UNIT_PRICE = 100_000n;

export function loadFeePayer(secret = process.env.SOLANA_FEE_PAYER_SECRET): Keypair | null {
  if (!secret) return null;
  const trimmed = secret.trim();
  try {
    const bytes = trimmed.startsWith("[") ? Uint8Array.from(JSON.parse(trimmed) as number[]) : bs58.decode(trimmed);
    return Keypair.fromSecretKey(bytes);
  } catch {
    console.error("[sponsor] SOLANA_FEE_PAYER_SECRET is not a valid base58 or JSON-array secret key.");
    return null;
  }
}

export interface SponsorCheckOptions {
  feePayer: PublicKey;
  programId: PublicKey;
  /** Wallet from the SIWS session; must be the authority of every hack_odds instruction. */
  sessionWallet: PublicKey;
  allowed?: readonly BuildableInstruction[];
}

export type SponsorCheck =
  | { ok: true; instructions: InstructionName[]; registersUser: boolean }
  | { ok: false; error: string };

function fail(error: string): SponsorCheck {
  return { ok: false, error };
}

function checkComputeBudget(ix: TransactionInstruction): string | null {
  if (ix.keys.length !== 0) return "Compute budget instruction must not take accounts.";
  const data = ix.data;
  if (data[0] === 2 && data.length === 5) {
    return data.readUInt32LE(1) <= MAX_COMPUTE_UNITS ? null : "Compute unit limit too high.";
  }
  if (data[0] === 3 && data.length === 9) {
    return data.readBigUInt64LE(1) <= MAX_COMPUTE_UNIT_PRICE ? null : "Compute unit price too high.";
  }
  return "Only compute unit limit and price are allowed.";
}

/** First byte of a serialized message has the high bit set for versioned transactions. */
export function isVersionedTransaction(raw: Uint8Array): boolean {
  // Skip the compact-u16 signature count and the 64-byte signatures.
  let offset = 0;
  let count = 0;
  let shift = 0;
  for (;;) {
    const byte = raw[offset++];
    if (byte === undefined) return false;
    count |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) break;
    shift += 7;
  }
  const first = raw[offset + count * 64];
  return first !== undefined && (first & 0x80) !== 0;
}

/**
 * Validates a client-built, user-signed transaction before the sponsor co-signs it.
 * Pure: no network access.
 */
export function checkSponsoredTransaction(tx: Transaction, opts: SponsorCheckOptions): SponsorCheck {
  const allowed = new Set(opts.allowed ?? SPONSORED_INSTRUCTIONS);
  if (!tx.feePayer || !tx.feePayer.equals(opts.feePayer)) return fail("Fee payer must be the sponsor.");
  if (!tx.recentBlockhash) return fail("Missing recent blockhash.");
  if (tx.instructions.length === 0 || tx.instructions.length > MAX_INSTRUCTIONS) {
    return fail(`Transactions may contain 1 to ${MAX_INSTRUCTIONS} instructions.`);
  }

  const names: InstructionName[] = [];
  let programInstructions = 0;
  for (const ix of tx.instructions) {
    if (ix.programId.equals(COMPUTE_BUDGET_PROGRAM_ID)) {
      const err = checkComputeBudget(ix);
      if (err) return fail(err);
      continue;
    }
    if (!ix.programId.equals(opts.programId)) return fail(`Program ${ix.programId.toBase58()} is not allowed.`);
    const name = instructionNameFor(ix.data);
    if (!name || !allowed.has(name as BuildableInstruction)) return fail(`Instruction ${name ?? "unknown"} is not sponsored.`);
    const layout = accountLayout(name as BuildableInstruction);
    if (ix.keys.length !== layout.length) return fail(`${name}: unexpected account list.`);

    const payerIdx = layout.findIndex((a) => a.name === "payer");
    const authIdx = layout.findIndex((a) => a.name === AUTHORITY_ACCOUNT[name as BuildableInstruction]);
    if (payerIdx < 0 || authIdx < 0) return fail(`${name}: layout has no payer or authority.`);
    if (!ix.keys[payerIdx].pubkey.equals(opts.feePayer)) return fail(`${name}: payer must be the sponsor.`);
    if (!ix.keys[authIdx].pubkey.equals(opts.sessionWallet)) return fail(`${name}: signer must be your signed-in wallet.`);
    if (!ix.keys[authIdx].isSigner) return fail(`${name}: authority must sign.`);
    for (let i = 0; i < ix.keys.length; i++) {
      if (i !== payerIdx && ix.keys[i].pubkey.equals(opts.feePayer)) return fail(`${name}: sponsor used outside the payer slot.`);
    }
    names.push(name);
    programInstructions++;
  }
  if (programInstructions === 0) return fail("No hack_odds instruction.");

  // Signers: exactly the sponsor (fee payer) and the session wallet.
  const message = tx.compileMessage();
  const signerKeys = message.accountKeys.slice(0, message.header.numRequiredSignatures);
  for (const key of signerKeys) {
    if (!key.equals(opts.feePayer) && !key.equals(opts.sessionWallet)) {
      return fail(`Unexpected signer ${key.toBase58()}.`);
    }
  }
  const signatureOf = (key: PublicKey) => tx.signatures.find((s) => s.publicKey.equals(key))?.signature ?? null;
  const isEmpty = (sig: Uint8Array | null) => !sig || sig.every((b) => b === 0);
  for (const key of signerKeys) {
    const sig = signatureOf(key);
    if (key.equals(opts.feePayer)) {
      if (!isEmpty(sig)) return fail("Sponsor signature must be empty.");
    } else if (isEmpty(sig)) {
      return fail("Transaction is missing your signature.");
    }
  }
  // Verify the signatures that are present (the sponsor's is still empty).
  if (!tx.verifySignatures(false)) return fail("Invalid signature.");

  return { ok: true, instructions: names, registersUser: names.includes("register_user") };
}

/** Wraps a legacy transaction as versioned so simulation never rewrites its blockhash. */
export function toVersioned(tx: Transaction): VersionedTransaction {
  const message = tx.compileMessage();
  const signatures = message.accountKeys.slice(0, message.header.numRequiredSignatures).map((key) => {
    const sig = tx.signatures.find((s) => s.publicKey.equals(key))?.signature;
    return sig ? new Uint8Array(sig) : new Uint8Array(64);
  });
  return new VersionedTransaction(message, signatures);
}

export async function simulate(connection: Connection, tx: Transaction) {
  const result = await connection.simulateTransaction(toVersioned(tx), {
    sigVerify: true,
    commitment: "confirmed",
    replaceRecentBlockhash: false,
  });
  return result.value;
}

/** Polls signature status until confirmed, failed or timed out. */
export async function waitForConfirmation(connection: Connection, signature: string, timeoutMs = 20_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const { value } = await connection.getSignatureStatuses([signature]);
    const status = value[0];
    if (status?.err) return { confirmed: false as const, err: status.err };
    if (status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized") {
      return { confirmed: true as const, err: null };
    }
    await new Promise((r) => setTimeout(r, 750));
  }
  return { confirmed: false as const, err: null };
}

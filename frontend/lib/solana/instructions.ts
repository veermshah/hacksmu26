import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import { BorshWriter } from "./borsh";
import { IX_DISCRIMINATOR, type InstructionName } from "./discriminators";
import { getProdV2Idl } from "./idl";
import {
  deriveConfigPda,
  deriveMarketPdaFromHash,
  deriveOrganizerPda,
  derivePositionPda,
  deriveUserAccountPda,
  slugHash as hashSlug,
} from "./pdas";
import { getHackOddsProgramId } from "./program-id";

/**
 * Instruction builders for hack_odds. Every user-facing instruction takes a separate
 * `payer` signer that pays rent (and, as the transaction fee payer, fees), so the
 * server can sponsor it through /api/tx/sponsor.
 *
 * Account order: taken from the bundled prod-v2 IDL (matched by name, so the program can
 * reorder freely); DEFAULT_ACCOUNTS mirrors it as a fallback and
 * lib/solana/__tests__/idl-conformance.test.ts keeps the two identical.
 */

interface AccountSpec {
  name: string;
  writable?: boolean;
  signer?: boolean;
  optional?: boolean;
}

export const DEFAULT_ACCOUNTS: Record<Exclude<InstructionName, "initialize_config">, AccountSpec[]> = {
  set_organizer: [
    { name: "payer", writable: true, signer: true },
    { name: "admin", signer: true },
    { name: "config" },
    { name: "organizer_authority" },
    { name: "organizer", writable: true },
    { name: "system_program" },
  ],
  register_user: [
    { name: "payer", writable: true, signer: true },
    { name: "user", signer: true },
    { name: "config", writable: true },
    { name: "user_account", writable: true },
    { name: "system_program" },
  ],
  create_market: [
    { name: "payer", writable: true, signer: true },
    { name: "creator", signer: true },
    { name: "config", writable: true },
    { name: "organizer", optional: true },
    { name: "market", writable: true },
    { name: "system_program" },
  ],
  buy: [
    { name: "payer", writable: true, signer: true },
    { name: "user", signer: true },
    { name: "user_account", writable: true },
    { name: "market", writable: true },
    { name: "position", writable: true },
    { name: "system_program" },
  ],
  sell: [
    { name: "payer", signer: true },
    { name: "user", signer: true },
    { name: "user_account", writable: true },
    { name: "market", writable: true },
    { name: "position", writable: true },
  ],
  close_market: [
    { name: "payer", signer: true },
    { name: "authority", signer: true },
    { name: "config" },
    { name: "market", writable: true },
  ],
  resolve_market: [
    { name: "payer", signer: true },
    { name: "authority", signer: true },
    { name: "config" },
    { name: "market", writable: true },
  ],
  claim: [
    { name: "payer", signer: true },
    { name: "user", signer: true },
    { name: "user_account", writable: true },
    { name: "market", writable: true },
    { name: "position", writable: true },
  ],
};

/** Names of the account that authorizes the action (the user or organizer). */
export const AUTHORITY_ACCOUNT: Record<Exclude<InstructionName, "initialize_config">, string> = {
  set_organizer: "admin",
  register_user: "user",
  create_market: "creator",
  buy: "user",
  sell: "user",
  close_market: "authority",
  resolve_market: "authority",
  claim: "user",
};

export type BuildableInstruction = keyof typeof DEFAULT_ACCOUNTS;

/** Account list for an instruction, in the order the program expects. */
export function accountLayout(name: BuildableInstruction): AccountSpec[] {
  const idl = getProdV2Idl();
  const fromIdl = idl?.instructions.find((ix) => ix.name === name);
  if (fromIdl) {
    return fromIdl.accounts.map((a) => ({
      name: a.name,
      writable: Boolean(a.writable),
      signer: Boolean(a.signer),
      optional: Boolean(a.optional),
    }));
  }
  return DEFAULT_ACCOUNTS[name];
}

export function accountIndex(name: BuildableInstruction, account: string): number {
  return accountLayout(name).findIndex((a) => a.name === account);
}

function build(
  name: BuildableInstruction,
  accounts: Record<string, PublicKey | null>,
  args: Uint8Array,
  programId: PublicKey,
): TransactionInstruction {
  const withSystem: Record<string, PublicKey | null> = { system_program: SystemProgram.programId, ...accounts };
  const keys = accountLayout(name).map((spec) => {
    const key = withSystem[spec.name];
    if (key === undefined || (key === null && !spec.optional)) {
      throw new Error(`${name}: missing account ${spec.name}`);
    }
    // Anchor encodes a missing optional account as the program id.
    if (key === null) return { pubkey: programId, isSigner: false, isWritable: false };
    return { pubkey: key, isSigner: Boolean(spec.signer), isWritable: Boolean(spec.writable) };
  });
  const data = new Uint8Array(8 + args.length);
  data.set(IX_DISCRIMINATOR[name], 0);
  data.set(args, 8);
  return new TransactionInstruction({ programId, keys, data: Buffer.from(data) });
}

export interface PayerArgs {
  /** Pays rent and fees: the sponsor's fee payer for gasless flows, or the user. */
  payer: PublicKey;
  programId?: PublicKey;
}

export function registerUserIx(input: PayerArgs & { authority: PublicKey }) {
  const programId = input.programId ?? getHackOddsProgramId();
  return build(
    "register_user",
    {
      config: deriveConfigPda(programId),
      user_account: deriveUserAccountPda(input.authority, programId),
      user: input.authority,
      payer: input.payer,
    },
    new Uint8Array(),
    programId,
  );
}

export const MAX_QUESTION_LENGTH = 160;
export const MAX_LABEL_LENGTH = 32;

export function createMarketIx(
  input: PayerArgs & {
    creator: PublicKey;
    slug: string;
    question: string;
    outcomeLabels: string[];
    liquidityB: bigint;
    closeTime: bigint;
    /** True when the creator signs as an approved organizer (false for the admin). */
    asOrganizer: boolean;
  },
) {
  const programId = input.programId ?? getHackOddsProgramId();
  if (new TextEncoder().encode(input.question).length > MAX_QUESTION_LENGTH) throw new Error("Question is too long.");
  if (input.outcomeLabels.length < 2 || input.outcomeLabels.length > 8) throw new Error("Markets need 2 to 8 outcomes.");
  for (const label of input.outcomeLabels) {
    if (!label || new TextEncoder().encode(label).length > MAX_LABEL_LENGTH) throw new Error("Outcome labels must be 1 to 32 bytes.");
  }
  const hash = hashSlug(input.slug);
  const args = new BorshWriter()
    .fixed(hash, 32)
    .string(input.question)
    .vec(input.outcomeLabels, (w, s) => w.string(s))
    .u64(input.liquidityB)
    .i64(input.closeTime)
    .toBytes();
  return build(
    "create_market",
    {
      config: deriveConfigPda(programId),
      organizer: input.asOrganizer ? deriveOrganizerPda(input.creator, programId) : null,
      market: deriveMarketPdaFromHash(hash, programId),
      creator: input.creator,
      payer: input.payer,
    },
    args,
    programId,
  );
}

function tradeAccounts(input: PayerArgs & { authority: PublicKey; market: PublicKey }, programId: PublicKey) {
  return {
    market: input.market,
    position: derivePositionPda(input.market, input.authority, programId),
    user_account: deriveUserAccountPda(input.authority, programId),
    user: input.authority,
    payer: input.payer,
  };
}

export function buyIx(
  input: PayerArgs & { authority: PublicKey; market: PublicKey; outcome: number; shares: bigint; maxCost: bigint },
) {
  const programId = input.programId ?? getHackOddsProgramId();
  const args = new BorshWriter().u8(input.outcome).u64(input.shares).u64(input.maxCost).toBytes();
  return build("buy", tradeAccounts(input, programId), args, programId);
}

export function sellIx(
  input: PayerArgs & { authority: PublicKey; market: PublicKey; outcome: number; shares: bigint; minProceeds: bigint },
) {
  const programId = input.programId ?? getHackOddsProgramId();
  const args = new BorshWriter().u8(input.outcome).u64(input.shares).u64(input.minProceeds).toBytes();
  return build("sell", tradeAccounts(input, programId), args, programId);
}

export function claimIx(input: PayerArgs & { authority: PublicKey; market: PublicKey }) {
  const programId = input.programId ?? getHackOddsProgramId();
  return build("claim", tradeAccounts(input, programId), new Uint8Array(), programId);
}

export function closeMarketIx(input: PayerArgs & { authority: PublicKey; market: PublicKey }) {
  const programId = input.programId ?? getHackOddsProgramId();
  return build(
    "close_market",
    { config: deriveConfigPda(programId), market: input.market, authority: input.authority, payer: input.payer },
    new Uint8Array(),
    programId,
  );
}

export function resolveMarketIx(
  input: PayerArgs & { authority: PublicKey; market: PublicKey; winningOutcome: number },
) {
  const programId = input.programId ?? getHackOddsProgramId();
  return build(
    "resolve_market",
    { config: deriveConfigPda(programId), market: input.market, authority: input.authority, payer: input.payer },
    new BorshWriter().u8(input.winningOutcome).toBytes(),
    programId,
  );
}

export function setOrganizerIx(
  input: PayerArgs & { admin: PublicKey; organizerAuthority: PublicKey; active: boolean },
) {
  const programId = input.programId ?? getHackOddsProgramId();
  return build(
    "set_organizer",
    {
      config: deriveConfigPda(programId),
      organizer: deriveOrganizerPda(input.organizerAuthority, programId),
      organizer_authority: input.organizerAuthority,
      admin: input.admin,
      payer: input.payer,
    },
    new BorshWriter().bool(input.active).toBytes(),
    programId,
  );
}

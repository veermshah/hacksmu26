import "dotenv/config";
import * as anchor from "@coral-xyz/anchor";
import {
  PublicKey,
  Connection,
  Keypair,
  clusterApiUrl,
  LAMPORTS_PER_SOL,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  SYSVAR_RENT_PUBKEY,
} from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const CLUSTER = process.env.SOLANA_CLUSTER ?? "devnet";
const RPC_URL = process.env.SOLANA_RPC_URL ?? clusterApiUrl(CLUSTER as "devnet");
const KEYPAIR_PATH = process.env.SOLANA_KEYPAIR_PATH ?? "~/.config/solana/id.json";
const PAYER_SECRET = process.env.SOLANA_PAYER_SECRET;

const PROGRAM_ID =
  process.env.HACKODDS_PROGRAM_ID ??
  process.env.NEXT_PUBLIC_HACKODDS_PROGRAM_ID ??
  "5L1zpnbgDyqcWeqKXp3cBmxhZ3kkX9GmsuZuajSxwme5";

const SHC_MINT = process.env.SHC_MINT;
const MARKET_SLUG = process.env.MARKET_SLUG ?? "submissions-exceed-120";
const MARKET_QUESTION =
  process.env.MARKET_QUESTION ??
  "Will total submissions exceed 120 by demo deadline?";
const MARKET_TYPE = process.env.MARKET_TYPE ?? "binary";
const MARKET_CLOSE_IN_HOURS = Number(process.env.MARKET_CLOSE_IN_HOURS ?? 24);
const OUTCOME_LABELS = (process.env.MARKET_OUTCOMES ?? "Yes,No")
  .split(",")
  .map((label) => label.trim())
  .filter((label) => label.length > 0);

const expandHome = (path: string) =>
  path.startsWith("~/") ? resolve(homedir(), path.slice(2)) : path;

const loadPayer = () => {
  if (PAYER_SECRET) {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(PAYER_SECRET)));
  }

  const fullPath = expandHome(KEYPAIR_PATH);
  const secret = JSON.parse(readFileSync(fullPath, "utf8")) as number[];
  return Keypair.fromSecretKey(Uint8Array.from(secret));
};

if (!SHC_MINT) {
  throw new Error("Missing SHC_MINT. Run create:shc first and set SHC_MINT in contracts/.env.");
}

if (!Number.isFinite(MARKET_CLOSE_IN_HOURS) || MARKET_CLOSE_IN_HOURS <= 0) {
  throw new Error("MARKET_CLOSE_IN_HOURS must be a positive number.");
}

if (OUTCOME_LABELS.length < 2 || OUTCOME_LABELS.length > 8) {
  throw new Error("MARKET_OUTCOMES must contain between 2 and 8 comma-separated labels.");
}

const instructionDiscriminator = (name: string): Buffer =>
  createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);

const encodeU32 = (value: number): Buffer => {
  const buf = Buffer.alloc(4);
  buf.writeUInt32LE(value, 0);
  return buf;
};

const encodeString = (value: string): Buffer => {
  const bytes = Buffer.from(value, "utf8");
  return Buffer.concat([encodeU32(bytes.length), bytes]);
};

const encodeInitializeMarketData = (params: {
  marketSlugHash: Uint8Array;
  question: string;
  marketType: string;
  closeTime: number;
  outcomeCount: number;
}): Buffer => {
  const closeTimeLe = new anchor.BN(params.closeTime).toArrayLike(Buffer, "le", 8);
  return Buffer.concat([
    instructionDiscriminator("initialize_market"),
    Buffer.from(params.marketSlugHash),
    encodeString(params.question),
    encodeString(params.marketType),
    closeTimeLe,
    Buffer.from([params.outcomeCount]),
  ]);
};

const encodeInitializeOutcomeData = (outcomeIndex: number, label: string): Buffer =>
  Buffer.concat([
    instructionDiscriminator("initialize_outcomes"),
    Buffer.from([outcomeIndex]),
    encodeString(label),
  ]);

const sendInstruction = async (
  provider: anchor.AnchorProvider,
  programId: PublicKey,
  keys: Array<{ pubkey: PublicKey; isSigner: boolean; isWritable: boolean }>,
  data: Buffer,
): Promise<string> => {
  const ix = new TransactionInstruction({ programId, keys, data });
  const tx = new Transaction().add(ix);
  return provider.sendAndConfirm(tx, []);
};

(async () => {
  console.log("[init-market] Starting...");
  const payer = loadPayer();
  console.log("[init-market] Payer:", payer.publicKey.toBase58());

  const connection = new Connection(RPC_URL, "confirmed");
  const provider = new anchor.AnchorProvider(
    connection,
    new anchor.Wallet(payer),
    anchor.AnchorProvider.defaultOptions(),
  );
  anchor.setProvider(provider);

  console.log("[init-market] Checking payer balance...");
  const payerBalance = await connection.getBalance(payer.publicKey);
  if (payerBalance < 0.05 * LAMPORTS_PER_SOL && CLUSTER === "devnet") {
    console.log("[init-market] Requesting airdrop...");
    const airdropSig = await connection.requestAirdrop(payer.publicKey, LAMPORTS_PER_SOL);
    await connection.confirmTransaction(airdropSig, "confirmed");
  }

  const programId = new PublicKey(PROGRAM_ID);
  const shcMint = new PublicKey(SHC_MINT);
  const marketSlugHashBytes = createHash("sha256").update(MARKET_SLUG).digest();

  const [configPda] = PublicKey.findProgramAddressSync([Buffer.from("config")], programId);
  const [marketPda] = PublicKey.findProgramAddressSync([Buffer.from("market"), marketSlugHashBytes], programId);
  const [vaultAuthorityPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("vault_auth"), marketPda.toBuffer()],
    programId,
  );
  const [vaultStatePda] = PublicKey.findProgramAddressSync(
    [Buffer.from("vault_state"), marketPda.toBuffer()],
    programId,
  );
  const vaultTokenAccount = getAssociatedTokenAddressSync(shcMint, vaultAuthorityPda, true);

  let marketInitSig: string | null = null;
  let configInitSig: string | null = null;
  let usedLegacyInitializeMarket = false;

  console.log("[init-market] Program:", programId.toBase58());
  console.log("[init-market] Mint:", shcMint.toBase58());
  console.log("[init-market] Market slug:", MARKET_SLUG);

  console.log("[init-market] Checking config PDA...");
  const existingConfig = await connection.getAccountInfo(configPda);
  if (!existingConfig) {
    try {
      console.log("[init-market] Sending initializeConfig...");
      configInitSig = await sendInstruction(
        provider,
        programId,
        [
          { pubkey: payer.publicKey, isSigner: true, isWritable: true },
          { pubkey: configPda, isSigner: false, isWritable: true },
          { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        ],
        instructionDiscriminator("initialize_config"),
      );
      console.log("[init-market] initializeConfig signature:", configInitSig);
    } catch (error) {
      console.log("[init-market] initializeConfig unavailable or failed, continuing with market init fallback.");
      console.error(error);
    }
  }

  console.log("[init-market] Checking market PDA...");
  const existingMarket = await connection.getAccountInfo(marketPda);
  if (!existingMarket) {
    const closeTimeSeconds = Math.floor(Date.now() / 1000) + Math.floor(MARKET_CLOSE_IN_HOURS * 3600);
    const marketData = encodeInitializeMarketData({
      marketSlugHash: marketSlugHashBytes,
      question: MARKET_QUESTION,
      marketType: MARKET_TYPE,
      closeTime: closeTimeSeconds,
      outcomeCount: OUTCOME_LABELS.length,
    });

    const modernKeys = [
      { pubkey: payer.publicKey, isSigner: true, isWritable: true },
      { pubkey: shcMint, isSigner: false, isWritable: false },
      { pubkey: marketPda, isSigner: false, isWritable: true },
      { pubkey: vaultAuthorityPda, isSigner: false, isWritable: false },
      { pubkey: vaultTokenAccount, isSigner: false, isWritable: true },
      { pubkey: vaultStatePda, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ];

    try {
      console.log("[init-market] Sending initializeMarket (modern layout)...");
      marketInitSig = await sendInstruction(provider, programId, modernKeys, marketData);
    } catch (modernError) {
      usedLegacyInitializeMarket = true;
      console.log("[init-market] Modern layout failed, retrying legacy layout...");
      console.error(modernError);

      const legacyKeys = [
        { pubkey: payer.publicKey, isSigner: true, isWritable: true },
        { pubkey: shcMint, isSigner: false, isWritable: false },
        { pubkey: marketPda, isSigner: false, isWritable: true },
        { pubkey: vaultAuthorityPda, isSigner: false, isWritable: false },
        { pubkey: vaultTokenAccount, isSigner: false, isWritable: true },
        { pubkey: vaultStatePda, isSigner: false, isWritable: true },
        { pubkey: configPda, isSigner: false, isWritable: true },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
      ];

      marketInitSig = await sendInstruction(provider, programId, legacyKeys, marketData);
    }

    console.log("[init-market] initializeMarket signature:", marketInitSig);
  }

  const outcomeSigs: Array<{ index: number; label: string; signature: string }> = [];
  for (let index = 0; index < OUTCOME_LABELS.length; index += 1) {
    const label = OUTCOME_LABELS[index];
    const [outcomePda] = PublicKey.findProgramAddressSync(
      [Buffer.from("outcome"), marketPda.toBuffer(), Buffer.from([index])],
      programId,
    );

    const existingOutcome = await connection.getAccountInfo(outcomePda);
    if (existingOutcome) {
      continue;
    }

    console.log(`[init-market] Sending initializeOutcomes for ${index}:${label}...`);
    const outcomeData = encodeInitializeOutcomeData(index, label);
    let outcomeSig: string;

    try {
      outcomeSig = await sendInstruction(
        provider,
        programId,
        [
          { pubkey: payer.publicKey, isSigner: true, isWritable: true },
          { pubkey: marketPda, isSigner: false, isWritable: true },
          { pubkey: outcomePda, isSigner: false, isWritable: true },
          { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        ],
        outcomeData,
      );
    } catch (modernOutcomeError) {
      console.log(`[init-market] Modern outcome layout failed for ${index}:${label}, retrying legacy config layout...`);
      console.error(modernOutcomeError);

      outcomeSig = await sendInstruction(
        provider,
        programId,
        [
          { pubkey: payer.publicKey, isSigner: true, isWritable: true },
          { pubkey: configPda, isSigner: false, isWritable: false },
          { pubkey: marketPda, isSigner: false, isWritable: true },
          { pubkey: outcomePda, isSigner: false, isWritable: true },
          { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        ],
        outcomeData,
      );
    }

    console.log(`[init-market] initializeOutcomes signature ${index}:${label}:`, outcomeSig);
    outcomeSigs.push({ index, label, signature: outcomeSig });
  }

  console.log("HackOdds market initialization complete");
  console.log("Cluster:", CLUSTER);
  console.log("Program ID:", programId.toBase58());
  console.log("SHC Mint:", shcMint.toBase58());
  console.log("Market Slug:", MARKET_SLUG);
  console.log("Market PDA:", marketPda.toBase58());
  console.log("Vault Token Account:", vaultTokenAccount.toBase58());
  console.log("InitializeMarket layout:", usedLegacyInitializeMarket ? "legacy" : "modern");

  if (configInitSig) {
    console.log("InitializeConfig Signature:", configInitSig);
  } else {
    console.log("InitializeConfig: skipped (config already exists or unsupported on deployed binary)");
  }

  if (marketInitSig) {
    console.log("InitializeMarket Signature:", marketInitSig);
  } else {
    console.log("InitializeMarket: skipped (market already exists)");
  }

  if (outcomeSigs.length > 0) {
    for (const entry of outcomeSigs) {
      console.log(`InitializeOutcome Signature [${entry.index}:${entry.label}]:`, entry.signature);
    }
  } else {
    console.log("InitializeOutcomes: skipped (all outcomes already exist)");
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

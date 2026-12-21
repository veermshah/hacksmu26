// Creates one market on the hack_odds program, and optionally the Config.
//
//   npm run init:market            (reads contracts/.env, see .env.example)
//
// The signing wallet must be the admin or an approved organizer. With
// INIT_CONFIG=true it first runs initialize_config, which only the
// program's upgrade authority can do. Refuses mainnet.

import "dotenv/config";
import * as anchor from "@coral-xyz/anchor";
import { BN, Program } from "@coral-xyz/anchor";
import { Connection, Keypair, PublicKey, SystemProgram, clusterApiUrl } from "@solana/web3.js";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const ONE = 1_000_000;
const BPF_LOADER_UPGRADEABLE = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");

const env = (key: string, fallback = ""): string => (process.env[key] ?? fallback).trim();

const CLUSTER = env("SOLANA_CLUSTER", "devnet");
const RPC_URL = env("SOLANA_RPC_URL") || (CLUSTER === "localnet" ? "http://127.0.0.1:8899" : clusterApiUrl("devnet"));
const KEYPAIR_PATH = env("SOLANA_KEYPAIR_PATH", "~/.config/solana/id.json");
const PAYER_SECRET = env("SOLANA_PAYER_SECRET");
const PROGRAM_ID = env("HACKODDS_PROGRAM_ID") || env("NEXT_PUBLIC_HACKODDS_PROGRAM_ID");

const INIT_CONFIG = env("INIT_CONFIG") === "true";
const SIGNUP_GRANT_CREDITS = Number(env("SIGNUP_GRANT_CREDITS", "1000"));
const MAX_LIQUIDITY_CREDITS = Number(env("MAX_LIQUIDITY_CREDITS", "10000"));

const MARKET_SLUG = env("MARKET_SLUG", "submissions-exceed-300");
const MARKET_QUESTION = env("MARKET_QUESTION", "Will total submissions exceed 300 by the demo deadline?");
const MARKET_LIQUIDITY_CREDITS = Number(env("MARKET_LIQUIDITY_CREDITS", "100"));
const MARKET_CLOSE_IN_HOURS = Number(env("MARKET_CLOSE_IN_HOURS", "24"));
const OUTCOME_LABELS = env("MARKET_OUTCOMES", "Yes,No")
  .split(",")
  .map((l) => l.trim())
  .filter((l) => l.length > 0);

function fail(message: string): never {
  console.error(`[init-market] ${message}`);
  process.exit(1);
}

if (CLUSTER === "mainnet-beta" || RPC_URL.includes("mainnet")) fail("Refusing to run against mainnet.");
if (OUTCOME_LABELS.length < 2 || OUTCOME_LABELS.length > 8) fail("MARKET_OUTCOMES needs 2 to 8 comma-separated labels.");
if (OUTCOME_LABELS.some((l) => Buffer.byteLength(l) > 32)) fail("Each outcome label must be at most 32 bytes.");
if (Buffer.byteLength(MARKET_QUESTION) > 160) fail("MARKET_QUESTION must be at most 160 bytes.");
if (!(MARKET_CLOSE_IN_HOURS > 0)) fail("MARKET_CLOSE_IN_HOURS must be a positive number.");
if (!(MARKET_LIQUIDITY_CREDITS > 0)) fail("MARKET_LIQUIDITY_CREDITS must be a positive number.");

const expandHome = (p: string) => (p.startsWith("~/") ? resolve(homedir(), p.slice(2)) : p);

function loadSigner(): Keypair {
  const secret = PAYER_SECRET || readFileSync(expandHome(KEYPAIR_PATH), "utf8");
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(secret) as number[]));
}

function loadIdl(): anchor.Idl {
  const candidates = [
    resolve(__dirname, "../target/idl/hack_odds.json"),
    resolve(__dirname, "../../frontend/lib/solana/idl/hack-odds.json"),
  ];
  const path = candidates.find((p) => existsSync(p));
  if (!path) fail("No IDL found. Run `anchor build` or `npm run idl` first.");
  const idl = JSON.parse(readFileSync(path, "utf8")) as anchor.Idl;
  if (PROGRAM_ID) idl.address = PROGRAM_ID;
  return idl;
}

async function main() {
  const signer = loadSigner();
  const connection = new Connection(RPC_URL, "confirmed");
  const provider = new anchor.AnchorProvider(connection, new anchor.Wallet(signer), {
    commitment: "confirmed",
  });
  const program = new Program(loadIdl(), provider);
  const programId = program.programId;
  const pda = (...seeds: Buffer[]) => PublicKey.findProgramAddressSync(seeds, programId)[0];

  const configPda = pda(Buffer.from("config"));
  const organizerPda = pda(Buffer.from("organizer"), signer.publicKey.toBuffer());
  const slugHash = createHash("sha256").update(MARKET_SLUG).digest();
  const marketPda = pda(Buffer.from("market"), slugHash);

  console.log("[init-market] cluster:", CLUSTER, RPC_URL);
  console.log("[init-market] program:", programId.toBase58());
  console.log("[init-market] signer:", signer.publicKey.toBase58());

  if (!(await connection.getAccountInfo(configPda))) {
    if (!INIT_CONFIG) fail("Config does not exist yet. Re-run with INIT_CONFIG=true as the upgrade authority.");
    const programData = PublicKey.findProgramAddressSync([programId.toBuffer()], BPF_LOADER_UPGRADEABLE)[0];
    const sig = await program.methods
      .initializeConfig(new BN(SIGNUP_GRANT_CREDITS * ONE), new BN(MAX_LIQUIDITY_CREDITS * ONE))
      .accountsPartial({
        payer: signer.publicKey,
        authority: signer.publicKey,
        config: configPda,
        program: programId,
        programData,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
    console.log("[init-market] initialize_config:", sig);
  }

  if (await connection.getAccountInfo(marketPda)) {
    console.log("[init-market] market already exists:", marketPda.toBase58());
    return;
  }

  // Pass the Organizer account when the signer has one; the admin passes none.
  const hasOrganizer = (await connection.getAccountInfo(organizerPda)) !== null;
  const closeTime = Math.floor(Date.now() / 1000) + Math.floor(MARKET_CLOSE_IN_HOURS * 3600);
  const sig = await program.methods
    .createMarket(
      [...slugHash],
      MARKET_QUESTION,
      OUTCOME_LABELS,
      new BN(Math.round(MARKET_LIQUIDITY_CREDITS * ONE)),
      new BN(closeTime),
    )
    .accountsPartial({
      payer: signer.publicKey,
      creator: signer.publicKey,
      config: configPda,
      // null tells Anchor to omit this optional account. The untyped IDL's
      // TypeScript types don't model optional accounts, hence the cast.
      organizer: hasOrganizer ? organizerPda : (null as unknown as PublicKey),
      market: marketPda,
      systemProgram: SystemProgram.programId,
    })
    .rpc();

  console.log("[init-market] create_market:", sig);
  console.log("[init-market] slug:", MARKET_SLUG);
  console.log("[init-market] market:", marketPda.toBase58());
  console.log("[init-market] outcomes:", OUTCOME_LABELS.join(", "));
  console.log("[init-market] closes:", new Date(closeTime * 1000).toISOString());
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

// Sets up a devnet STAGING copy of hack_odds after a fresh deploy:
//   1. initialize_config (signer must be the program's upgrade authority)
//   2. set_organizer for STAGING_ORGANIZER
//   3. sends devnet SOL to the gasless fee payer and the organizer
//
// Used by .github/workflows/staging-devnet.yml. Refuses mainnet.
//   HACKODDS_PROGRAM_ID, SOLANA_RPC_URL, SOLANA_KEYPAIR_PATH,
//   STAGING_ORGANIZER, STAGING_FEE_PAYER, FEE_PAYER_SOL, ORGANIZER_SOL

import * as anchor from "@coral-xyz/anchor";
import { BN, Program } from "@coral-xyz/anchor";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const ONE = 1_000_000;
const BPF_LOADER_UPGRADEABLE = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
const env = (k: string, d = "") => (process.env[k] ?? d).trim();

function fail(message: string): never {
  console.error(`[setup-staging] ${message}`);
  process.exit(1);
}

const RPC_URL = env("SOLANA_RPC_URL", "https://api.devnet.solana.com");
if (RPC_URL.includes("mainnet")) fail("Refusing to run against mainnet.");
const PROGRAM_ID = env("HACKODDS_PROGRAM_ID") || fail("HACKODDS_PROGRAM_ID is required.");
const ORGANIZER = env("STAGING_ORGANIZER") || fail("STAGING_ORGANIZER is required.");
const FEE_PAYER = env("STAGING_FEE_PAYER") || fail("STAGING_FEE_PAYER is required.");
const FEE_PAYER_SOL = Number(env("FEE_PAYER_SOL", "1"));
const ORGANIZER_SOL = Number(env("ORGANIZER_SOL", "0.05"));
const SIGNUP_GRANT_CREDITS = Number(env("SIGNUP_GRANT_CREDITS", "1000"));
const MAX_LIQUIDITY_CREDITS = Number(env("MAX_LIQUIDITY_CREDITS", "10000"));

const keypairPath = env("SOLANA_KEYPAIR_PATH", "~/.config/solana/id.json").replace(/^~\//, `${homedir()}/`);
const signer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(keypairPath, "utf8")) as number[]));

function loadIdl(): anchor.Idl {
  const path = resolve(__dirname, "../target/idl/hack_odds.json");
  if (!existsSync(path)) fail("target/idl/hack_odds.json missing. Run `anchor build` first.");
  const idl = JSON.parse(readFileSync(path, "utf8")) as anchor.Idl;
  idl.address = PROGRAM_ID;
  return idl;
}

async function topUp(connection: Connection, to: PublicKey, sol: number) {
  if (!(sol > 0)) return;
  const have = await connection.getBalance(to);
  const want = Math.round(sol * LAMPORTS_PER_SOL);
  if (have >= want) {
    console.log(`[setup-staging] ${to.toBase58()} already has ${have / LAMPORTS_PER_SOL} SOL`);
    return;
  }
  const tx = new Transaction().add(
    SystemProgram.transfer({ fromPubkey: signer.publicKey, toPubkey: to, lamports: want - have }),
  );
  const sig = await sendAndConfirmTransaction(connection, tx, [signer], { commitment: "confirmed" });
  console.log(`[setup-staging] funded ${to.toBase58()} with ${(want - have) / LAMPORTS_PER_SOL} SOL: ${sig}`);
}

async function main() {
  const connection = new Connection(RPC_URL, "confirmed");
  const provider = new anchor.AnchorProvider(connection, new anchor.Wallet(signer), { commitment: "confirmed" });
  const program = new Program(loadIdl(), provider);
  const programId = program.programId;
  const pda = (...seeds: Buffer[]) => PublicKey.findProgramAddressSync(seeds, programId)[0];
  const configPda = pda(Buffer.from("config"));
  const organizer = new PublicKey(ORGANIZER);

  console.log("[setup-staging] program:", programId.toBase58());
  console.log("[setup-staging] admin:", signer.publicKey.toBase58());

  if (!(await connection.getAccountInfo(configPda))) {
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
    console.log("[setup-staging] initialize_config:", sig);
  } else {
    console.log("[setup-staging] config already exists");
  }

  const organizerPda = pda(Buffer.from("organizer"), organizer.toBuffer());
  if (!(await connection.getAccountInfo(organizerPda))) {
    const sig = await program.methods
      .setOrganizer(true)
      .accountsPartial({
        payer: signer.publicKey,
        admin: signer.publicKey,
        config: configPda,
        organizer: organizerPda,
        organizerAuthority: organizer,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
    console.log("[setup-staging] set_organizer:", sig);
  } else {
    console.log("[setup-staging] organizer already approved");
  }

  await topUp(connection, new PublicKey(FEE_PAYER), FEE_PAYER_SOL);
  await topUp(connection, organizer, ORGANIZER_SOL);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

import "dotenv/config";
import {
  Connection,
  Keypair,
  PublicKey,
  clusterApiUrl,
  LAMPORTS_PER_SOL,
  sendAndConfirmTransaction,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  createInitializeMint2Instruction,
  getMinimumBalanceForRentExemptMint,
  MINT_SIZE,
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
  mintTo,
  getOrCreateAssociatedTokenAccount,
} from "@solana/spl-token";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const CLUSTER = process.env.SOLANA_CLUSTER ?? "devnet";
const RPC_URL = process.env.SOLANA_RPC_URL ?? clusterApiUrl(CLUSTER as "devnet");
const DECIMALS = Number(process.env.SHC_DECIMALS ?? 6);
const INITIAL_SUPPLY = Number(process.env.SHC_INITIAL_SUPPLY_BASE_UNITS ?? 0);
const RECIPIENT = process.env.SHC_RECIPIENT;
const PAYER_SECRET = process.env.SOLANA_PAYER_SECRET;
const KEYPAIR_PATH = process.env.SOLANA_KEYPAIR_PATH ?? "~/.config/solana/id.json";

const expandHome = (p: string) => (p.startsWith("~/") ? resolve(homedir(), p.slice(2)) : p);

const loadPayer = () => {
  if (PAYER_SECRET) {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(PAYER_SECRET)));
  }

  const fullPath = expandHome(KEYPAIR_PATH);
  const secret = JSON.parse(readFileSync(fullPath, "utf8")) as number[];
  return Keypair.fromSecretKey(Uint8Array.from(secret));
};

if (Number.isNaN(DECIMALS) || DECIMALS < 0 || DECIMALS > 9) {
  throw new Error("SHC_DECIMALS must be an integer between 0 and 9.");
}

const payer = loadPayer();

(async () => {
  const connection = new Connection(RPC_URL, "confirmed");
  const mint = Keypair.generate();
  const recipient = new PublicKey(RECIPIENT ?? payer.publicKey);

  const rent = await getMinimumBalanceForRentExemptMint(connection);
  const recipientAta = getAssociatedTokenAddressSync(mint.publicKey, recipient);

  const balance = await connection.getBalance(payer.publicKey);
  if (balance < 0.05 * LAMPORTS_PER_SOL) {
    console.log("Low payer balance on", CLUSTER, "requesting airdrop...");
    const airdropSig = await connection.requestAirdrop(payer.publicKey, LAMPORTS_PER_SOL);
    await connection.confirmTransaction(airdropSig, "confirmed");
  }

  const tx = new Transaction().add(
    SystemProgram.createAccount({
      fromPubkey: payer.publicKey,
      newAccountPubkey: mint.publicKey,
      space: MINT_SIZE,
      lamports: rent,
      programId: TOKEN_PROGRAM_ID,
    }),
    createInitializeMint2Instruction(
      mint.publicKey,
      DECIMALS,
      payer.publicKey,
      payer.publicKey,
      TOKEN_PROGRAM_ID,
    ),
    createAssociatedTokenAccountIdempotentInstruction(
      payer.publicKey,
      recipientAta,
      recipient,
      mint.publicKey,
    ),
  );

  const createSig = await sendAndConfirmTransaction(connection, tx, [payer, mint]);

  if (INITIAL_SUPPLY > 0) {
    const ata = await getOrCreateAssociatedTokenAccount(
      connection,
      payer,
      mint.publicKey,
      recipient,
    );
    await mintTo(connection, payer, mint.publicKey, ata.address, payer, INITIAL_SUPPLY);
  }

  console.log("SHC mint created");
  console.log("Cluster:", CLUSTER);
  console.log("Create Signature:", createSig);
  console.log("Mint Address:", mint.publicKey.toBase58());
  console.log("Token Account Address:", recipientAta.toBase58());
  console.log("Owner Wallet:", recipient.toBase58());
  console.log("Decimals:", DECIMALS);
  console.log("Initial Supply Minted (base units):", INITIAL_SUPPLY);
  console.log("SPL mint does not enforce name/symbol. Display SolHackCoin (SHC) in frontend metadata.");
})();

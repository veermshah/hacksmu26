import "dotenv/config";
import { Connection, Keypair, PublicKey, clusterApiUrl } from "@solana/web3.js";
import { getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const CLUSTER = process.env.SOLANA_CLUSTER ?? "devnet";
const RPC_URL = process.env.SOLANA_RPC_URL ?? clusterApiUrl(CLUSTER as "devnet");
const SHC_MINT = process.env.SHC_MINT;
const RECIPIENT = process.env.SHC_RECIPIENT;
const AMOUNT = Number(process.env.SHC_MINT_AMOUNT ?? 1_000_000);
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

if (!SHC_MINT) {
  throw new Error("Missing SHC_MINT env var.");
}
if (Number.isNaN(AMOUNT) || AMOUNT <= 0) {
  throw new Error("SHC_MINT_AMOUNT must be a positive integer in base units.");
}

const payer = loadPayer();

(async () => {
  const connection = new Connection(RPC_URL, "confirmed");
  const mint = new PublicKey(SHC_MINT);
  const recipient = new PublicKey(RECIPIENT ?? payer.publicKey);

  const recipientAta = await getOrCreateAssociatedTokenAccount(
    connection,
    payer,
    mint,
    recipient,
  );

  const sig = await mintTo(
    connection,
    payer,
    mint,
    recipientAta.address,
    payer,
    AMOUNT,
  );

  console.log("SHC minted");
  console.log("Cluster:", CLUSTER);
  console.log("Mint Signature:", sig);
  console.log("Mint Address:", mint.toBase58());
  console.log("Recipient Wallet:", recipient.toBase58());
  console.log("Recipient Token Account Address:", recipientAta.address.toBase58());
  console.log("Amount Minted (base units):", AMOUNT);
})();

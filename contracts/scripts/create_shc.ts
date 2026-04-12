import "dotenv/config";
import {
  Connection,
  Keypair,
  PublicKey,
  clusterApiUrl,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  createInitializeMint2Instruction,
  getMinimumBalanceForRentExemptMint,
  MINT_SIZE,
  createAssociatedTokenAccountInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";

const CLUSTER = process.env.SOLANA_CLUSTER ?? "devnet";
const RPC_URL = process.env.SOLANA_RPC_URL ?? clusterApiUrl(CLUSTER as "devnet");
const DECIMALS = Number(process.env.SHC_DECIMALS ?? 6);
const PAYER_SECRET = process.env.SOLANA_PAYER_SECRET;

if (!PAYER_SECRET) {
  throw new Error("Missing SOLANA_PAYER_SECRET env var. Use a JSON array private key for a devnet wallet.");
}

const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(PAYER_SECRET)));

(async () => {
  const connection = new Connection(RPC_URL, "confirmed");
  const mint = Keypair.generate();

  const rent = await getMinimumBalanceForRentExemptMint(connection);
  const ata = getAssociatedTokenAddressSync(mint.publicKey, payer.publicKey);

  const tx = new (await import("@solana/web3.js")).Transaction().add(
    (await import("@solana/web3.js")).SystemProgram.createAccount({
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
    createAssociatedTokenAccountInstruction(
      payer.publicKey,
      ata,
      payer.publicKey,
      mint.publicKey,
      TOKEN_PROGRAM_ID,
    ),
  );

  const sig = await sendAndConfirmTransaction(connection, tx, [payer, mint]);

  console.log("SHC mint created.");
  console.log("Cluster:", CLUSTER);
  console.log("Signature:", sig);
  console.log("Mint:", mint.publicKey.toBase58());
  console.log("Payer ATA:", ata.toBase58());
  console.log("Label this mint in UI as SolHackCoin (SHC)");
})();

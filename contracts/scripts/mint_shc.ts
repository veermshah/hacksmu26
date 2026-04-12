import "dotenv/config";
import { Connection, Keypair, PublicKey, clusterApiUrl } from "@solana/web3.js";
import { getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";

const CLUSTER = process.env.SOLANA_CLUSTER ?? "devnet";
const RPC_URL = process.env.SOLANA_RPC_URL ?? clusterApiUrl(CLUSTER as "devnet");
const PAYER_SECRET = process.env.SOLANA_PAYER_SECRET;
const SHC_MINT = process.env.SHC_MINT;
const RECIPIENT = process.env.SHC_RECIPIENT;
const AMOUNT = Number(process.env.SHC_MINT_AMOUNT ?? 1000000);

if (!PAYER_SECRET || !SHC_MINT) {
  throw new Error("Missing SOLANA_PAYER_SECRET or SHC_MINT env var.");
}

const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(PAYER_SECRET)));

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

  console.log("Minted SHC.");
  console.log("Cluster:", CLUSTER);
  console.log("Signature:", sig);
  console.log("Recipient:", recipient.toBase58());
  console.log("Recipient ATA:", recipientAta.address.toBase58());
  console.log("Amount (base units):", AMOUNT);
})();

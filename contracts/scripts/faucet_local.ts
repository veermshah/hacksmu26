import "dotenv/config";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  clusterApiUrl,
} from "@solana/web3.js";
import {
  createMint,
  getOrCreateAssociatedTokenAccount,
  mintTo,
} from "@solana/spl-token";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const CLUSTER = process.env.SOLANA_CLUSTER ?? "localnet";
const RPC_URL =
  process.env.SOLANA_RPC_URL ??
  (CLUSTER === "devnet"
    ? clusterApiUrl("devnet")
    : "http://127.0.0.1:8899");
const TEST_WALLETS = Number(process.env.SHC_TEST_WALLETS ?? 3);
const TEST_MINT_PER_WALLET = Number(process.env.SHC_TEST_MINT_PER_WALLET ?? 1_000_000);
const DECIMALS = Number(process.env.SHC_DECIMALS ?? 6);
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

(async () => {
  const connection = new Connection(RPC_URL, "confirmed");
  const payer = loadPayer();

  const balance = await connection.getBalance(payer.publicKey);
  if (balance < 0.05 * LAMPORTS_PER_SOL) {
    try {
      const sig = await connection.requestAirdrop(payer.publicKey, LAMPORTS_PER_SOL);
      await connection.confirmTransaction(sig, "confirmed");
    } catch {
      // Localnet/devnet faucet may be unavailable; continue and let tx fail naturally.
    }
  }

  const mint = await createMint(
    connection,
    payer,
    payer.publicKey,
    null,
    DECIMALS,
  );

  console.log("Local faucet SHC mint:", mint.toBase58());

  for (let i = 0; i < TEST_WALLETS; i += 1) {
    const wallet = Keypair.generate();
    try {
      const sig = await connection.requestAirdrop(wallet.publicKey, LAMPORTS_PER_SOL);
      await connection.confirmTransaction(sig, "confirmed");
    } catch {
      // Ignore if faucet is unavailable.
    }

    const ata = await getOrCreateAssociatedTokenAccount(
      connection,
      payer,
      mint,
      wallet.publicKey,
    );

    const mintSig = await mintTo(
      connection,
      payer,
      mint,
      ata.address,
      payer,
      TEST_MINT_PER_WALLET,
    );

    console.log(`Wallet ${i + 1}: ${wallet.publicKey.toBase58()}`);
    console.log(`Token ATA ${i + 1}: ${ata.address.toBase58()}`);
    console.log(`Mint signature ${i + 1}: ${mintSig}`);
  }

  console.log("Tip: Use these generated wallets only for local testing.");
})();

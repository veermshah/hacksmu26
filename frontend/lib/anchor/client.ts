import { AnchorProvider, type Idl, Program } from "@coral-xyz/anchor/dist/browser/index.js";
import type { Connection, PublicKey, Transaction } from "@solana/web3.js";
import { PublicKey as Web3PublicKey } from "@solana/web3.js";
import { createSolanaConnection } from "../solana/connection";
import type { WalletSigner } from "../../types/onchain";

interface AnchorWallet {
  publicKey: PublicKey;
  signTransaction: (tx: Transaction) => Promise<Transaction>;
  signAllTransactions: (txs: Transaction[]) => Promise<Transaction[]>;
}

export function getHackOddsProgramId(): PublicKey {
  const programId = process.env.NEXT_PUBLIC_HACKODDS_PROGRAM_ID;
  if (!programId) {
    throw new Error("Missing NEXT_PUBLIC_HACKODDS_PROGRAM_ID.");
  }
  return new Web3PublicKey(programId);
}

export function toAnchorWallet(wallet: WalletSigner): AnchorWallet {
  if (!wallet.publicKey || !wallet.signTransaction || !wallet.signAllTransactions) {
    throw new Error("Connected wallet with signTransaction/signAllTransactions is required.");
  }

  return {
    publicKey: wallet.publicKey,
    signTransaction: wallet.signTransaction,
    signAllTransactions: wallet.signAllTransactions,
  };
}

export function createAnchorProvider(wallet: WalletSigner, connection?: Connection): AnchorProvider {
  const conn = connection ?? createSolanaConnection();
  const anchorWallet = toAnchorWallet(wallet);
  return new AnchorProvider(conn, anchorWallet as any, AnchorProvider.defaultOptions());
}

export function createHackOddsProgram(
  wallet: WalletSigner,
  idl: Idl,
  connection?: Connection,
): Program {
  // TODO: Replace Program<any> usage with generated HackOdds IDL types from contracts build artifacts.
  const provider = createAnchorProvider(wallet, connection);
  // Anchor 0.30+ constructor is (idl, provider) — programId comes from idl.address.
  // Passing (idl, programId, provider) shifts args so provider lands in the
  // "coder" slot, breaking account deserialization entirely.
  return new (Program as any)(idl, provider);
}

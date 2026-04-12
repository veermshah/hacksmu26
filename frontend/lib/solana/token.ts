import {
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { PublicKey, Transaction } from "@solana/web3.js";
import { createSolanaConnection } from "./connection";
import type { WalletSigner } from "../../types/onchain";

export function getShcMint(): PublicKey {
  const mint = process.env.NEXT_PUBLIC_SHC_MINT;
  if (!mint) {
    throw new Error("Missing NEXT_PUBLIC_SHC_MINT.");
  }

  return new PublicKey(mint);
}

export async function getOrCreateAssociatedTokenAccount(params: {
  wallet: WalletSigner;
  owner?: PublicKey;
  mint?: PublicKey;
}): Promise<{ tokenAccount: PublicKey; created: boolean; signature?: string }> {
  const { wallet } = params;
  if (!wallet.publicKey) {
    throw new Error("Wallet must be connected.");
  }
  if (!wallet.sendTransaction) {
    throw new Error("Wallet does not support sendTransaction().");
  }

  const connection = createSolanaConnection();
  const owner = params.owner ?? wallet.publicKey;
  const mint = params.mint ?? getShcMint();

  const tokenAccount = getAssociatedTokenAddressSync(mint, owner);
  const existing = await connection.getAccountInfo(tokenAccount);
  if (existing) {
    return { tokenAccount, created: false };
  }

  const ix = createAssociatedTokenAccountInstruction(
    wallet.publicKey,
    tokenAccount,
    owner,
    mint,
  );

  const tx = new Transaction().add(ix);
  const signature = await wallet.sendTransaction(tx, connection);
  await connection.confirmTransaction(signature, "confirmed");

  return { tokenAccount, created: true, signature };
}

export async function getShcBalance(walletAddress: string): Promise<{ amount: bigint; uiAmount: number }> {
  const owner = new PublicKey(walletAddress);
  const connection = createSolanaConnection();
  const mint = getShcMint();
  const accounts = await connection.getParsedTokenAccountsByOwner(owner, {
    mint,
    programId: TOKEN_PROGRAM_ID,
  });

  if (accounts.value.length === 0) {
    return { amount: 0n, uiAmount: 0 };
  }

  let amount = 0n;
  let uiAmount = 0;

  for (const account of accounts.value) {
    const tokenAmount = account.account.data.parsed.info.tokenAmount as {
      amount?: string;
      uiAmount?: number | null;
    };

    amount += BigInt(tokenAmount.amount ?? "0");
    uiAmount += tokenAmount.uiAmount ?? 0;
  }

  return {
    amount,
    uiAmount,
  };
}

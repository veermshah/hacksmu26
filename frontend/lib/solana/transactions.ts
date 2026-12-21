import {
  ComputeBudgetProgram,
  PublicKey,
  Transaction,
  type Connection,
  type TransactionInstruction,
} from "@solana/web3.js";

/**
 * LMSR buys on 8-outcome markets are heavy i128 math, so every transaction asks for
 * this compute limit (the sponsor allowlist accepts up to 400k).
 */
export const DEFAULT_COMPUTE_UNIT_LIMIT = 400_000;

/** Assembles a legacy transaction whose fee payer is `feePayer` (the sponsor for gasless flows). */
export async function buildTransaction(
  connection: Connection,
  instructions: TransactionInstruction[],
  feePayer: PublicKey,
  computeUnitLimit = DEFAULT_COMPUTE_UNIT_LIMIT,
): Promise<Transaction> {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  return assembleTransaction(instructions, feePayer, blockhash, lastValidBlockHeight, computeUnitLimit);
}

/** Pure variant of buildTransaction for when the caller already has a blockhash. */
export function assembleTransaction(
  instructions: TransactionInstruction[],
  feePayer: PublicKey,
  blockhash: string,
  lastValidBlockHeight: number,
  computeUnitLimit = DEFAULT_COMPUTE_UNIT_LIMIT,
): Transaction {
  const tx = new Transaction({ feePayer, blockhash, lastValidBlockHeight });
  if (computeUnitLimit > 0) tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: computeUnitLimit }));
  tx.add(...instructions);
  return tx;
}

/** base64 of a partially signed transaction, as /api/tx/sponsor expects. */
export function serializePartial(tx: Transaction): string {
  return Buffer.from(tx.serialize({ requireAllSignatures: false, verifySignatures: false })).toString("base64");
}

export function deserializeTransaction(base64: string): Transaction {
  return Transaction.from(Buffer.from(base64, "base64"));
}

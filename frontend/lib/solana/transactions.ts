import { PublicKey, Transaction, type Connection, type TransactionInstruction } from "@solana/web3.js";

/** Assembles a legacy transaction whose fee payer is `feePayer` (the sponsor for gasless flows). */
export async function buildTransaction(
  connection: Connection,
  instructions: TransactionInstruction[],
  feePayer: PublicKey,
): Promise<Transaction> {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer, blockhash, lastValidBlockHeight });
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

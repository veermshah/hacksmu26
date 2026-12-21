"use client";

import { Connection, Transaction } from "@solana/web3.js";
import { confirmSignatureByPolling } from "../../../lib/solana/confirm";
import { getSolanaRpcUrl, isUsingRpcProxy } from "../../../lib/solana/connection";

/**
 * Browser side of a chain write: the server action built an unsigned transaction, the
 * user's wallet signs it, and it goes to /api/tx/sponsor (gasless) or, when sponsorship
 * is off, the wallet's own RPC send.
 */

export interface TransactionSigner {
  /** base58 address of the signing wallet. */
  address: string;
  signMessage(message: Uint8Array): Promise<Uint8Array>;
  /** Signs a serialized legacy transaction and returns it serialized. */
  signTransaction(transaction: Uint8Array): Promise<Uint8Array>;
}

export interface BuiltTransaction {
  transaction: string;
  sponsored: boolean;
}

export class TransactionError extends Error {
  constructor(message: string, readonly details?: unknown) {
    super(message);
    this.name = "TransactionError";
  }
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

/** Pulls the Anchor error name (e.g. "InsufficientBalance") out of simulation logs. */
export function programErrorFrom(logs: unknown): string | null {
  if (!Array.isArray(logs)) return null;
  for (const line of logs) {
    const match = typeof line === "string" ? line.match(/Error Code: (\w+)/) : null;
    if (match) return match[1];
  }
  return null;
}

async function sendViaSponsor(signed: Uint8Array): Promise<string> {
  const res = await fetch("/api/tx/sponsor", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ transaction: bytesToBase64(signed) }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    signature?: string;
    error?: string | null | object;
    logs?: string[];
    retryAfter?: number;
  };
  if (!res.ok || !json.signature) {
    const code = programErrorFrom(json.logs);
    const message = code ?? (typeof json.error === "string" ? json.error : res.status === 429 ? "rate limited (429)" : "Transaction failed.");
    throw new TransactionError(message, json);
  }
  return json.signature;
}

async function sendViaWallet(signed: Uint8Array): Promise<string> {
  const connection = new Connection(getSolanaRpcUrl(), "confirmed");
  const tx = Transaction.from(signed);
  let signature: string;
  try {
    signature = await connection.sendRawTransaction(signed, { preflightCommitment: "confirmed" });
  } catch (error) {
    const logs = (error as { logs?: string[] }).logs;
    throw new TransactionError(programErrorFrom(logs) ?? (error instanceof Error ? error.message : "Transaction failed."), error);
  }
  const lastValidBlockHeight = tx.lastValidBlockHeight ?? (await connection.getBlockHeight("confirmed")) + 150;
  let err: unknown;
  if (isUsingRpcProxy()) {
    // The same-origin proxy can't carry websocket subscriptions, so poll for the status.
    ({ err } = await confirmSignatureByPolling(
      {
        getSignatureStatuses: (signatures) => connection.getSignatureStatuses(signatures),
        getBlockHeight: (commitment) => connection.getBlockHeight(commitment),
      },
      signature,
      lastValidBlockHeight,
    ).catch((error: unknown) => {
      throw new TransactionError(error instanceof Error ? error.message : "Transaction was not confirmed.", error);
    }));
  } else {
    const result = await connection.confirmTransaction(
      { signature, blockhash: tx.recentBlockhash!, lastValidBlockHeight },
      "confirmed",
    );
    err = result.value.err;
  }
  if (err) throw new TransactionError("Transaction failed on chain.", err);
  return signature;
}

export async function signAndSend(
  built: BuiltTransaction,
  signer: TransactionSigner,
  onWalletSent?: (signature: string) => Promise<unknown>,
): Promise<string> {
  const signed = await signer.signTransaction(base64ToBytes(built.transaction));
  if (built.sponsored) return sendViaSponsor(signed);
  const signature = await sendViaWallet(signed);
  await onWalletSent?.(signature).catch(() => undefined);
  return signature;
}

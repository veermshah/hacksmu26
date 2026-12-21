import { ed25519 } from "@noble/curves/ed25519.js";
import { Keypair, Transaction } from "@solana/web3.js";
import type { TransactionSigner } from "./submit";

/**
 * Guest wallet: a devnet-only keypair held in this browser's localStorage, so someone with
 * no wallet extension and no Privy account can still play. It signs the same SIWS message
 * and the same transactions as any other wallet, so the server session is identical.
 *
 * Storage format: localStorage[GUEST_WALLET_STORAGE_KEY] = JSON array of the 64 secret-key
 * bytes (seed + public key), the same format as a Solana CLI keypair file. If a valid key
 * is already there it is reused, so a test harness can pre-seed a known keypair.
 */
export const GUEST_WALLET_STORAGE_KEY = "hackodds.guestWallet.v1";

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Guest keys live in a browser, so they are never allowed on mainnet. */
export function isGuestWalletAllowed(network: string | undefined = process.env.NEXT_PUBLIC_SOLANA_NETWORK): boolean {
  const n = (network ?? "").trim().toLowerCase();
  return !n.startsWith("mainnet");
}

function assertAllowed(network: string | undefined) {
  if (!isGuestWalletAllowed(network)) throw new Error("Guest wallets only work on devnet.");
}

/** Parses a stored secret key; null unless it is 64 bytes whose public half matches the seed. */
export function parseGuestSecret(raw: string | null | undefined): Uint8Array | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(value) || value.length !== 64) return null;
  if (!value.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) return null;
  const bytes = Uint8Array.from(value as number[]);
  try {
    const derived = ed25519.getPublicKey(bytes.slice(0, 32));
    for (let i = 0; i < 32; i++) if (derived[i] !== bytes[32 + i]) return null;
  } catch {
    return null;
  }
  return bytes;
}

function read(storage: KeyValueStorage): string | null {
  try {
    return storage.getItem(GUEST_WALLET_STORAGE_KEY);
  } catch {
    return null;
  }
}

/** The stored guest keypair, or null if there is none (or it is unusable, or this is mainnet). */
export function loadGuestKeypair(
  storage: KeyValueStorage,
  network: string | undefined = process.env.NEXT_PUBLIC_SOLANA_NETWORK,
): Keypair | null {
  if (!isGuestWalletAllowed(network)) return null;
  const secret = parseGuestSecret(read(storage));
  return secret ? Keypair.fromSecretKey(secret, { skipValidation: true }) : null;
}

/** Reuses the stored guest keypair or creates and stores a new one. */
export function getOrCreateGuestKeypair(
  storage: KeyValueStorage,
  network: string | undefined = process.env.NEXT_PUBLIC_SOLANA_NETWORK,
): Keypair {
  assertAllowed(network);
  const existing = loadGuestKeypair(storage, network);
  if (existing) return existing;
  const keypair = Keypair.generate();
  try {
    storage.setItem(GUEST_WALLET_STORAGE_KEY, exportGuestWalletJson(keypair));
  } catch {
    throw new Error("Guest play needs browser storage. Turn off private browsing or allow site data, then try again.");
  }
  if (!parseGuestSecret(read(storage))) {
    throw new Error("Guest play needs browser storage. Turn off private browsing or allow site data, then try again.");
  }
  return keypair;
}

export function clearGuestWallet(storage: KeyValueStorage) {
  try {
    storage.removeItem(GUEST_WALLET_STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
}

/** The keypair as a Solana CLI keypair file (JSON array of 64 numbers). */
export function exportGuestWalletJson(keypair: Keypair): string {
  return JSON.stringify(Array.from(keypair.secretKey));
}

/** A TransactionSigner backed by the guest keypair (same interface as wallet-adapter and Privy signers). */
export function createGuestSigner(keypair: Keypair): TransactionSigner {
  const address = keypair.publicKey.toBase58();
  const seed = keypair.secretKey.slice(0, 32);
  return {
    address,
    async signMessage(message) {
      return ed25519.sign(message, seed);
    },
    async signTransaction(bytes) {
      const tx = Transaction.from(bytes);
      if (!tx.signatures.some((s) => s.publicKey.equals(keypair.publicKey))) {
        throw new Error("The guest wallet is not a signer of this transaction.");
      }
      tx.partialSign(keypair);
      return tx.serialize({ requireAllSignatures: false, verifySignatures: false });
    },
  };
}

/** window.localStorage, or null where it doesn't exist or is blocked. */
export function browserStorage(): KeyValueStorage | null {
  try {
    return typeof window !== "undefined" && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

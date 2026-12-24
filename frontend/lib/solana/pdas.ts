import { PublicKey } from "@solana/web3.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { getHackOddsProgramId } from "./program-id";

const enc = new TextEncoder();
const seed = (s: string) => enc.encode(s);

/** sha256 of the market slug (the slug itself lives off-chain). */
export function slugHash(slug: string): Uint8Array {
  return sha256(enc.encode(slug));
}

export function deriveConfigPda(programId = getHackOddsProgramId()): PublicKey {
  return PublicKey.findProgramAddressSync([seed("config")], programId)[0];
}

export function deriveUserAccountPda(authority: PublicKey, programId = getHackOddsProgramId()): PublicKey {
  return PublicKey.findProgramAddressSync([seed("user"), authority.toBytes()], programId)[0];
}

export function deriveOrganizerPda(authority: PublicKey, programId = getHackOddsProgramId()): PublicKey {
  return PublicKey.findProgramAddressSync([seed("organizer"), authority.toBytes()], programId)[0];
}

export function deriveMarketPdaFromHash(hash: Uint8Array, programId = getHackOddsProgramId()): PublicKey {
  if (hash.length !== 32) throw new RangeError("slug hash must be 32 bytes");
  return PublicKey.findProgramAddressSync([seed("market"), hash], programId)[0];
}

export function deriveMarketPda(slug: string, programId = getHackOddsProgramId()): PublicKey {
  return deriveMarketPdaFromHash(slugHash(slug), programId);
}

export function derivePositionPda(market: PublicKey, owner: PublicKey, programId = getHackOddsProgramId()): PublicKey {
  return PublicKey.findProgramAddressSync([seed("position"), market.toBytes(), owner.toBytes()], programId)[0];
}

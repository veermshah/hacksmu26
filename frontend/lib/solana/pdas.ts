import { PublicKey } from "@solana/web3.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { getHackOddsProgramId } from "../anchor/client";

export const PDA_SEEDS = {
  market: "market",
  outcome: "outcome",
  position: "position",
  vaultAuth: "vault_auth",
  vaultState: "vault_state",
  config: "config",
} as const;

export async function slugToHashBytes(slug: string): Promise<Uint8Array> {
  const data = new TextEncoder().encode(slug);
  return sha256(data);
}

export function deriveConfigPda(programId: PublicKey = getHackOddsProgramId()): [PublicKey, number] {
  return PublicKey.findProgramAddressSync([Buffer.from(PDA_SEEDS.config)], programId);
}

export async function deriveMarketPda(marketSlug: string, programId: PublicKey = getHackOddsProgramId()): Promise<[PublicKey, number, Uint8Array]> {
  const hash = await slugToHashBytes(marketSlug);
  const [pda, bump] = PublicKey.findProgramAddressSync(
    [Buffer.from(PDA_SEEDS.market), Buffer.from(hash)],
    programId,
  );
  return [pda, bump, hash];
}

export function deriveOutcomePda(
  market: PublicKey,
  outcomeIndex: number,
  programId: PublicKey = getHackOddsProgramId(),
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from(PDA_SEEDS.outcome), market.toBuffer(), Buffer.from([outcomeIndex])],
    programId,
  );
}

export function derivePositionPda(
  user: PublicKey,
  market: PublicKey,
  outcomeIndex: number,
  programId: PublicKey = getHackOddsProgramId(),
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from(PDA_SEEDS.position), user.toBuffer(), market.toBuffer(), Buffer.from([outcomeIndex])],
    programId,
  );
}

export function deriveVaultAuthorityPda(
  market: PublicKey,
  programId: PublicKey = getHackOddsProgramId(),
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from(PDA_SEEDS.vaultAuth), market.toBuffer()],
    programId,
  );
}

export function deriveVaultStatePda(
  market: PublicKey,
  programId: PublicKey = getHackOddsProgramId(),
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from(PDA_SEEDS.vaultState), market.toBuffer()],
    programId,
  );
}

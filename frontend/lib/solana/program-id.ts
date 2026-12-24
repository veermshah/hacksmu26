import { PublicKey } from "@solana/web3.js";

/** hack_odds program id from NEXT_PUBLIC_HACKODDS_PROGRAM_ID. */
export function getHackOddsProgramId(): PublicKey {
  const id = process.env.NEXT_PUBLIC_HACKODDS_PROGRAM_ID;
  if (!id) throw new Error("Missing NEXT_PUBLIC_HACKODDS_PROGRAM_ID.");
  return new PublicKey(id);
}

export function isProgramConfigured(): boolean {
  try {
    getHackOddsProgramId();
    return true;
  } catch {
    return false;
  }
}

export const COMPUTE_BUDGET_PROGRAM_ID = new PublicKey("ComputeBudget111111111111111111111111111111");

import bundledHackOddsIdl from "./idl/hack-odds.json";

/** Minimal shape of an Anchor 0.30+ IDL that this client reads. */
export interface IdlAccountItem {
  name: string;
  writable?: boolean;
  signer?: boolean;
  optional?: boolean;
  address?: string;
}
export interface IdlInstruction {
  name: string;
  discriminator?: number[];
  accounts: IdlAccountItem[];
  args: { name: string; type: unknown }[];
}
export interface HackOddsIdl {
  address: string;
  metadata?: { name?: string; version?: string };
  instructions: IdlInstruction[];
  accounts?: { name: string; discriminator?: number[] }[];
  events?: { name: string; discriminator?: number[] }[];
  types?: unknown[];
}

const HACK_ODDS_IDL = bundledHackOddsIdl as unknown as HackOddsIdl;

export function getBundledHackOddsIdl(): HackOddsIdl {
  return HACK_ODDS_IDL;
}

/**
 * The bundled IDL is only trusted for account ordering once it describes the prod-v2
 * program (it has `register_user`). The pre-v2 IDL is ignored.
 */
export function getProdV2Idl(): HackOddsIdl | null {
  return HACK_ODDS_IDL.instructions?.some((ix) => ix.name === "register_user") ? HACK_ODDS_IDL : null;
}

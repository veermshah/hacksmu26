import type { Idl } from "@coral-xyz/anchor";
import bundledHackOddsIdl from "./idl/hack-odds.json";

const HACK_ODDS_IDL = bundledHackOddsIdl as Idl;

export function getBundledHackOddsIdl(): Idl {
  return HACK_ODDS_IDL;
}

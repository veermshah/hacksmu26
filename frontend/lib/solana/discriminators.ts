import { sha256 } from "@noble/hashes/sha2.js";

/** Anchor discriminators: first 8 bytes of sha256("<namespace>:<name>"). */
export function anchorDiscriminator(namespace: "global" | "account" | "event", name: string): Uint8Array {
  return sha256(new TextEncoder().encode(`${namespace}:${name}`)).slice(0, 8);
}

export const INSTRUCTION_NAMES = [
  "initialize_config",
  "set_organizer",
  "register_user",
  "create_market",
  "buy",
  "sell",
  "close_market",
  "resolve_market",
  "claim",
] as const;
export type InstructionName = (typeof INSTRUCTION_NAMES)[number];

export const ACCOUNT_NAMES = ["Config", "UserAccount", "Organizer", "Market", "Position"] as const;
export type AccountName = (typeof ACCOUNT_NAMES)[number];

export const EVENT_NAMES = ["UserRegistered", "MarketCreated", "Traded", "MarketClosed", "MarketResolved", "Claimed"] as const;
export type EventName = (typeof EVENT_NAMES)[number];

export const IX_DISCRIMINATOR = Object.fromEntries(
  INSTRUCTION_NAMES.map((n) => [n, anchorDiscriminator("global", n)]),
) as Record<InstructionName, Uint8Array>;

export const ACCOUNT_DISCRIMINATOR = Object.fromEntries(
  ACCOUNT_NAMES.map((n) => [n, anchorDiscriminator("account", n)]),
) as Record<AccountName, Uint8Array>;

export const EVENT_DISCRIMINATOR = Object.fromEntries(
  EVENT_NAMES.map((n) => [n, anchorDiscriminator("event", n)]),
) as Record<EventName, Uint8Array>;

export function bytesEqual(a: Uint8Array, b: Uint8Array, length = b.length): boolean {
  if (a.length < length || b.length < length) return false;
  for (let i = 0; i < length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export function instructionNameFor(data: Uint8Array): InstructionName | null {
  for (const name of INSTRUCTION_NAMES) if (bytesEqual(data, IX_DISCRIMINATOR[name])) return name;
  return null;
}

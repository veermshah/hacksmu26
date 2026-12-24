import type { PublicKey } from "@solana/web3.js";
import { BorshReader } from "./borsh";
import { ACCOUNT_DISCRIMINATOR, type AccountName, bytesEqual } from "./discriminators";

/** On-chain account types (spec "Program: hack_odds"). Amounts are micro units. */
export interface ConfigAccount {
  admin: PublicKey;
  signupGrant: bigint;
  maxLiquidityB: bigint;
  totalSubsidy: bigint;
  totalUsers: bigint;
  bump: number;
}

export interface UserAccountData {
  authority: PublicKey;
  balance: bigint;
  totalVolume: bigint;
  realizedPnl: bigint;
  createdAt: bigint;
  bump: number;
}

export interface OrganizerAccount {
  authority: PublicKey;
  approvedBy: PublicKey;
  active: boolean;
  bump: number;
}

export type MarketStatusOnchain = "open" | "closed" | "resolved";
const MARKET_STATUS: MarketStatusOnchain[] = ["open", "closed", "resolved"];

export interface MarketAccount {
  creator: PublicKey;
  slugHash: Uint8Array;
  question: string;
  outcomeLabels: string[];
  liquidityB: bigint;
  q: bigint[];
  pool: bigint;
  subsidy: bigint;
  totalVolume: bigint;
  closeTime: bigint;
  status: MarketStatusOnchain;
  winningOutcome: number | null;
  createdAt: bigint;
  resolvedAt: bigint | null;
  bump: number;
}

export interface PositionAccount {
  market: PublicKey;
  owner: PublicKey;
  shares: bigint[];
  costBasis: bigint;
  claimed: boolean;
  bump: number;
}

function reader(name: AccountName, data: Uint8Array): BorshReader {
  if (!bytesEqual(data, ACCOUNT_DISCRIMINATOR[name])) throw new Error(`Not a ${name} account`);
  return new BorshReader(data, 8);
}

export function decodeConfig(data: Uint8Array): ConfigAccount {
  const r = reader("Config", data);
  return {
    admin: r.pubkey(),
    signupGrant: r.u64(),
    maxLiquidityB: r.u64(),
    totalSubsidy: r.u64(),
    totalUsers: r.u64(),
    bump: r.u8(),
  };
}

export function decodeUserAccount(data: Uint8Array): UserAccountData {
  const r = reader("UserAccount", data);
  return {
    authority: r.pubkey(),
    balance: r.u64(),
    totalVolume: r.u64(),
    realizedPnl: r.i64(),
    createdAt: r.i64(),
    bump: r.u8(),
  };
}

export function decodeOrganizer(data: Uint8Array): OrganizerAccount {
  const r = reader("Organizer", data);
  return { authority: r.pubkey(), approvedBy: r.pubkey(), active: r.bool(), bump: r.u8() };
}

export function decodeMarket(data: Uint8Array): MarketAccount {
  const r = reader("Market", data);
  const creator = r.pubkey();
  const slugHash = r.fixed(32);
  const question = r.string();
  const outcomeLabels = r.vec((x) => x.string());
  const liquidityB = r.u64();
  const q = r.vec((x) => x.u64());
  const pool = r.u64();
  const subsidy = r.u64();
  const totalVolume = r.u64();
  const closeTime = r.i64();
  const statusIdx = r.u8();
  const status = MARKET_STATUS[statusIdx];
  if (!status) throw new Error("Unknown market status");
  const winningOutcome = r.option((x) => x.u8());
  const createdAt = r.i64();
  const resolvedAt = r.option((x) => x.i64());
  const bump = r.u8();
  return {
    creator,
    slugHash,
    question,
    outcomeLabels,
    liquidityB,
    q,
    pool,
    subsidy,
    totalVolume,
    closeTime,
    status,
    winningOutcome,
    createdAt,
    resolvedAt,
    bump,
  };
}

export function decodePosition(data: Uint8Array): PositionAccount {
  const r = reader("Position", data);
  return {
    market: r.pubkey(),
    owner: r.pubkey(),
    shares: r.vec((x) => x.u64()),
    costBasis: r.u64(),
    claimed: r.bool(),
    bump: r.u8(),
  };
}

/** Byte offsets used for getProgramAccounts memcmp filters (after the 8-byte discriminator). */
export const OFFSETS = {
  marketCreator: 8,
  marketSlugHash: 40,
  positionMarket: 8,
  positionOwner: 40,
  userAuthority: 8,
  organizerAuthority: 8,
} as const;

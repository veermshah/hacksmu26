import { PublicKey, type Connection, type GetProgramAccountsFilter } from "@solana/web3.js";
import bs58 from "bs58";
import {
  OFFSETS,
  decodeConfig,
  decodeMarket,
  decodeOrganizer,
  decodePosition,
  decodeUserAccount,
  type ConfigAccount,
  type MarketAccount,
  type OrganizerAccount,
  type PositionAccount,
  type UserAccountData,
} from "./accounts";
import { createSolanaConnection } from "./connection";
import { ACCOUNT_DISCRIMINATOR, type AccountName } from "./discriminators";
import {
  deriveConfigPda,
  deriveMarketPda,
  deriveOrganizerPda,
  derivePositionPda,
  deriveUserAccountPda,
} from "./pdas";
import { getHackOddsProgramId } from "./program-id";

/** Read-only chain access for the hack_odds program (used by the indexer and as the data fallback). */

export interface Keyed<T> {
  pubkey: PublicKey;
  account: T;
}

function discriminatorFilter(name: AccountName): GetProgramAccountsFilter {
  return { memcmp: { offset: 0, bytes: bs58.encode(ACCOUNT_DISCRIMINATOR[name]) } };
}

async function fetchOne<T>(connection: Connection, address: PublicKey, decode: (d: Uint8Array) => T): Promise<T | null> {
  const info = await connection.getAccountInfo(address, "confirmed");
  if (!info) return null;
  try {
    return decode(new Uint8Array(info.data));
  } catch {
    return null;
  }
}

async function fetchAll<T>(
  connection: Connection,
  name: AccountName,
  decode: (d: Uint8Array) => T,
  extra: GetProgramAccountsFilter[] = [],
  programId = getHackOddsProgramId(),
): Promise<Keyed<T>[]> {
  const rows = await connection.getProgramAccounts(programId, {
    commitment: "confirmed",
    filters: [discriminatorFilter(name), ...extra],
  });
  const out: Keyed<T>[] = [];
  for (const row of rows) {
    try {
      out.push({ pubkey: row.pubkey, account: decode(new Uint8Array(row.account.data)) });
    } catch {
      // Skip accounts that don't decode (e.g. from an older program layout).
    }
  }
  return out;
}

export function getConnection(): Connection {
  return createSolanaConnection();
}

export function fetchConfig(connection = getConnection()): Promise<ConfigAccount | null> {
  return fetchOne(connection, deriveConfigPda(), decodeConfig);
}

export function fetchUserAccount(authority: PublicKey, connection = getConnection()): Promise<UserAccountData | null> {
  return fetchOne(connection, deriveUserAccountPda(authority), decodeUserAccount);
}

export function fetchOrganizer(authority: PublicKey, connection = getConnection()): Promise<OrganizerAccount | null> {
  return fetchOne(connection, deriveOrganizerPda(authority), decodeOrganizer);
}

export function fetchMarketBySlug(slug: string, connection = getConnection()): Promise<MarketAccount | null> {
  return fetchOne(connection, deriveMarketPda(slug), decodeMarket);
}

export function fetchMarketByAddress(address: PublicKey, connection = getConnection()): Promise<MarketAccount | null> {
  return fetchOne(connection, address, decodeMarket);
}

export function fetchPosition(market: PublicKey, owner: PublicKey, connection = getConnection()): Promise<PositionAccount | null> {
  return fetchOne(connection, derivePositionPda(market, owner), decodePosition);
}

export function fetchAllMarkets(connection = getConnection()) {
  return fetchAll(connection, "Market", decodeMarket);
}

export function fetchAllUserAccounts(connection = getConnection()) {
  return fetchAll(connection, "UserAccount", decodeUserAccount);
}

export function fetchAllOrganizers(connection = getConnection()) {
  return fetchAll(connection, "Organizer", decodeOrganizer);
}

export function fetchAllPositions(connection = getConnection()) {
  return fetchAll(connection, "Position", decodePosition);
}

export function fetchPositionsByOwner(owner: PublicKey, connection = getConnection()) {
  return fetchAll(connection, "Position", decodePosition, [
    { memcmp: { offset: OFFSETS.positionOwner, bytes: owner.toBase58() } },
  ]);
}

export function fetchPositionsByMarket(market: PublicKey, connection = getConnection()) {
  return fetchAll(connection, "Position", decodePosition, [
    { memcmp: { offset: OFFSETS.positionMarket, bytes: market.toBase58() } },
  ]);
}

/** Admin (config.admin) or an active organizer. */
export async function getOnchainRole(
  wallet: PublicKey,
  connection = getConnection(),
): Promise<{ admin: boolean; organizer: boolean }> {
  const [config, organizer] = await Promise.all([fetchConfig(connection), fetchOrganizer(wallet, connection)]);
  return {
    admin: Boolean(config?.admin.equals(wallet)),
    organizer: Boolean(organizer?.active),
  };
}

export type { ConfigAccount, MarketAccount, OrganizerAccount, PositionAccount, UserAccountData };

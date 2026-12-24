import { PublicKey, type Connection, type ParsedTransactionWithMeta, type VersionedTransactionResponse } from "@solana/web3.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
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
} from "../../../lib/solana/accounts";
import { createSolanaConnection } from "../../../lib/solana/connection";
import { ACCOUNT_DISCRIMINATOR, bytesEqual } from "../../../lib/solana/discriminators";
import { eventsFromLogs } from "../../../lib/solana/events";
import {
  fetchAllMarkets,
  fetchAllOrganizers,
  fetchAllPositions,
  fetchAllUserAccounts,
  fetchConfig,
  type Keyed,
} from "../../../lib/solana/program";
import { getHackOddsProgramId, isProgramConfigured } from "../../../lib/solana/program-id";
import { pricesMicro } from "../lmsr";
import { createAdminSupabaseClient } from "../../supabase/server";

/**
 * Fills the Supabase read cache from the hack_odds program.
 * - syncAll: every program account + Traded/Claimed events since the last cursor.
 * - ingestSignature: one confirmed transaction (called by /api/tx/sponsor after it lands).
 * Writes use the service role; everything is an idempotent upsert.
 */

const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const iso = (unixSeconds: bigint | number | null | undefined) =>
  unixSeconds === null || unixSeconds === undefined ? null : new Date(Number(unixSeconds) * 1000).toISOString();
const str = (v: bigint) => v.toString();

export function marketRow(pubkey: PublicKey, m: MarketAccount, slug: string, traders?: number) {
  let prices: string[] = [];
  try {
    prices = pricesMicro(m.liquidityB, m.q).map(str);
  } catch {
    prices = [];
  }
  return {
    slug,
    slug_hash: hex(m.slugHash),
    address: pubkey.toBase58(),
    creator_wallet: m.creator.toBase58(),
    question: m.question,
    outcome_labels: m.outcomeLabels,
    liquidity_b: str(m.liquidityB),
    q: m.q.map(str),
    prices,
    pool: str(m.pool),
    subsidy: str(m.subsidy),
    total_volume: str(m.totalVolume),
    close_time: iso(m.closeTime),
    status: m.status,
    winning_outcome: m.winningOutcome,
    onchain_created_at: iso(m.createdAt),
    resolved_at: iso(m.resolvedAt),
    synced_at: new Date().toISOString(),
    ...(traders === undefined ? {} : { traders }),
  };
}

export function userRow(pubkey: PublicKey, u: UserAccountData) {
  void pubkey;
  return {
    wallet: u.authority.toBase58(),
    balance: str(u.balance),
    total_volume: str(u.totalVolume),
    realized_pnl: str(u.realizedPnl),
    registered_at: iso(u.createdAt),
    synced_at: new Date().toISOString(),
  };
}

export function positionRow(pubkey: PublicKey, p: PositionAccount) {
  return {
    market_address: p.market.toBase58(),
    owner_wallet: p.owner.toBase58(),
    address: pubkey.toBase58(),
    shares: p.shares.map(str),
    cost_basis: str(p.costBasis),
    claimed: p.claimed,
    synced_at: new Date().toISOString(),
  };
}

export function organizerRow(o: OrganizerAccount) {
  return {
    wallet: o.authority.toBase58(),
    active: o.active,
    approved_by: o.approvedBy.toBase58(),
    synced_at: new Date().toISOString(),
  };
}

export function configRow(c: ConfigAccount) {
  return {
    id: true,
    admin: c.admin.toBase58(),
    signup_grant: str(c.signupGrant),
    max_liquidity_b: str(c.maxLiquidityB),
    total_subsidy: str(c.totalSubsidy),
    total_users: str(c.totalUsers),
    synced_at: new Date().toISOString(),
  };
}

async function check<T extends { error: { message: string } | null }>(label: string, p: PromiseLike<T>): Promise<T> {
  const res = await p;
  if (res.error) throw new Error(`[indexer] ${label}: ${res.error.message}`);
  return res;
}

const CHUNK = 500;
async function upsertChunked(db: SupabaseClient, table: string, rows: object[], onConflict: string) {
  for (let i = 0; i < rows.length; i += CHUNK) {
    await check(`upsert ${table}`, db.from(table).upsert(rows.slice(i, i + CHUNK), { onConflict }));
  }
}

async function upsertMarkets(db: SupabaseClient, markets: Keyed<MarketAccount>[], traders: Map<string, number>) {
  if (markets.length === 0) return;
  const hashes = markets.map((m) => hex(m.account.slugHash));
  const existing = new Map<string, string>();
  for (let i = 0; i < hashes.length; i += CHUNK) {
    const { data } = await check(
      "select markets",
      db.from("markets").select("slug, slug_hash").in("slug_hash", hashes.slice(i, i + CHUNK)),
    );
    for (const row of (data ?? []) as { slug: string; slug_hash: string }[]) existing.set(row.slug_hash, row.slug);
  }
  const rows = markets.map(({ pubkey, account }) => {
    const slug = existing.get(hex(account.slugHash)) ?? pubkey.toBase58();
    return marketRow(pubkey, account, slug, traders.get(pubkey.toBase58()));
  });
  await upsertChunked(db, "markets", rows, "slug_hash");
}

function traderCounts(positions: Keyed<PositionAccount>[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { account } of positions) {
    const key = account.market.toBase58();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

type AnyTx = VersionedTransactionResponse | ParsedTransactionWithMeta;

export function tradeRowsFromTransaction(signature: string, tx: AnyTx) {
  if (!tx.meta || tx.meta.err) return [];
  const blockTime = tx.blockTime ? new Date(tx.blockTime * 1000).toISOString() : null;
  return eventsFromLogs(tx.meta.logMessages).map((e, i) =>
    e.kind === "traded"
      ? {
          signature,
          event_index: i,
          slot: tx.slot,
          block_time: blockTime,
          market_address: e.market.toBase58(),
          wallet: e.user.toBase58(),
          outcome: e.outcome,
          side: e.side,
          shares: str(e.shares),
          amount: str(e.amount),
          q_after: e.qAfter.map(str),
          pool_after: str(e.poolAfter),
        }
      : {
          signature,
          event_index: i,
          slot: tx.slot,
          block_time: blockTime,
          market_address: e.market.toBase58(),
          wallet: e.user.toBase58(),
          outcome: e.outcome,
          side: "claim",
          shares: str(e.payout),
          amount: str(e.payout),
          q_after: null,
          pool_after: null,
        },
  );
}

async function getCursor(db: SupabaseClient, key: string): Promise<string | null> {
  const { data } = await check("select cursor", db.from("indexer_state").select("value").eq("key", key).maybeSingle());
  return (data as { value: string } | null)?.value ?? null;
}

async function setCursor(db: SupabaseClient, key: string, value: string) {
  await check(
    "set cursor",
    db.from("indexer_state").upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" }),
  );
}

async function fetchTransactions(connection: Connection, signatures: string[]) {
  const out: { signature: string; tx: VersionedTransactionResponse | null }[] = [];
  for (let i = 0; i < signatures.length; i += 25) {
    const batch = signatures.slice(i, i + 25);
    const txs = await connection.getTransactions(batch, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
    batch.forEach((signature, j) => out.push({ signature, tx: txs[j] }));
  }
  return out;
}

export interface SyncResult {
  skipped?: string;
  markets: number;
  users: number;
  positions: number;
  organizers: number;
  trades: number;
  signaturesScanned: number;
  backlogTruncated: boolean;
}

const TRADES_CURSOR = "trades_head_signature";

/** Full refresh of accounts plus new events since the last run. */
export async function syncAll(opts: { maxSignaturePages?: number } = {}): Promise<SyncResult> {
  const empty: SyncResult = { markets: 0, users: 0, positions: 0, organizers: 0, trades: 0, signaturesScanned: 0, backlogTruncated: false };
  const db = createAdminSupabaseClient();
  if (!db) return { ...empty, skipped: "Supabase service role is not configured." };
  if (!isProgramConfigured()) return { ...empty, skipped: "NEXT_PUBLIC_HACKODDS_PROGRAM_ID is not set." };
  const connection = createSolanaConnection();

  const [config, markets, users, positions, organizers] = await Promise.all([
    fetchConfig(connection),
    fetchAllMarkets(connection),
    fetchAllUserAccounts(connection),
    fetchAllPositions(connection),
    fetchAllOrganizers(connection),
  ]);

  if (config) await check("upsert config", db.from("program_config").upsert(configRow(config), { onConflict: "id" }));
  await upsertMarkets(db, markets, traderCounts(positions));
  await upsertChunked(db, "user_accounts", users.map((u) => userRow(u.pubkey, u.account)), "wallet");
  await upsertChunked(db, "positions", positions.map((p) => positionRow(p.pubkey, p.account)), "market_address,owner_wallet");
  await upsertChunked(db, "organizers", organizers.map((o) => organizerRow(o.account)), "wallet");

  // Events since the stored head signature (newest first from the RPC).
  const head = await getCursor(db, TRADES_CURSOR);
  const programId = getHackOddsProgramId();
  const maxPages = opts.maxSignaturePages ?? 5;
  const signatures: string[] = [];
  let before: string | undefined;
  let truncated = false;
  for (let page = 0; ; page++) {
    if (page >= maxPages) {
      truncated = true;
      break;
    }
    const list = await connection.getSignaturesForAddress(programId, { before, until: head ?? undefined, limit: 1000 }, "confirmed");
    for (const s of list) if (!s.err) signatures.push(s.signature);
    if (list.length < 1000) break;
    before = list[list.length - 1].signature;
  }
  if (truncated) console.warn(`[indexer] more than ${maxPages * 1000} new signatures; older ones in this gap are skipped.`);

  let tradeCount = 0;
  const txs = await fetchTransactions(connection, signatures);
  const rows = txs.flatMap(({ signature, tx }) => (tx ? tradeRowsFromTransaction(signature, tx) : []));
  await upsertChunked(db, "trades", rows, "signature,event_index");
  tradeCount = rows.length;

  const newest = (await connection.getSignaturesForAddress(programId, { limit: 1 }, "confirmed"))[0]?.signature;
  if (signatures.length > 0) await setCursor(db, TRADES_CURSOR, signatures[0]);
  else if (!head && newest) await setCursor(db, TRADES_CURSOR, newest);

  return {
    markets: markets.length,
    users: users.length,
    positions: positions.length,
    organizers: organizers.length,
    trades: tradeCount,
    signaturesScanned: signatures.length,
    backlogTruncated: truncated,
  };
}

/** Refreshes the cache for every hack_odds account a transaction touched, plus its events. */
export async function ingestSignature(signature: string): Promise<{ trades: number; accounts: number } | { skipped: string }> {
  const db = createAdminSupabaseClient();
  if (!db) return { skipped: "Supabase service role is not configured." };
  if (!isProgramConfigured()) return { skipped: "Program id not configured." };
  const connection = createSolanaConnection();
  const programId = getHackOddsProgramId();

  const tx = await connection.getTransaction(signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
  if (!tx) return { skipped: "Transaction not found yet." };

  const rows = tradeRowsFromTransaction(signature, tx);
  if (rows.length) await upsertChunked(db, "trades", rows, "signature,event_index");

  const keys = tx.transaction.message.staticAccountKeys;
  const infos = await connection.getMultipleAccountsInfo(keys, "confirmed");
  const markets: Keyed<MarketAccount>[] = [];
  const users: Keyed<UserAccountData>[] = [];
  const positions: Keyed<PositionAccount>[] = [];
  const organizers: OrganizerAccount[] = [];
  let config: ConfigAccount | null = null;
  infos.forEach((info, i) => {
    if (!info || !info.owner.equals(programId)) return;
    const data = new Uint8Array(info.data);
    const pubkey = keys[i];
    try {
      if (bytesEqual(data, ACCOUNT_DISCRIMINATOR.Market)) markets.push({ pubkey, account: decodeMarket(data) });
      else if (bytesEqual(data, ACCOUNT_DISCRIMINATOR.UserAccount)) users.push({ pubkey, account: decodeUserAccount(data) });
      else if (bytesEqual(data, ACCOUNT_DISCRIMINATOR.Position)) positions.push({ pubkey, account: decodePosition(data) });
      else if (bytesEqual(data, ACCOUNT_DISCRIMINATOR.Organizer)) organizers.push(decodeOrganizer(data));
      else if (bytesEqual(data, ACCOUNT_DISCRIMINATOR.Config)) config = decodeConfig(data);
    } catch {
      // ignore undecodable accounts
    }
  });

  await upsertChunked(db, "positions", positions.map((p) => positionRow(p.pubkey, p.account)), "market_address,owner_wallet");
  const traders = new Map<string, number>();
  for (const m of markets) {
    const { count } = await check(
      "count positions",
      db.from("positions").select("owner_wallet", { count: "exact", head: true }).eq("market_address", m.pubkey.toBase58()),
    );
    traders.set(m.pubkey.toBase58(), count ?? 0);
  }
  await upsertMarkets(db, markets, traders);
  await upsertChunked(db, "user_accounts", users.map((u) => userRow(u.pubkey, u.account)), "wallet");
  await upsertChunked(db, "organizers", organizers.map(organizerRow), "wallet");
  if (config) await check("upsert config", db.from("program_config").upsert(configRow(config), { onConflict: "id" }));

  return { trades: rows.length, accounts: markets.length + users.length + positions.length + organizers.length };
}

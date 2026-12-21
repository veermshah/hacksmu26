import { PublicKey } from "@solana/web3.js";
import { BorshReader } from "./borsh";
import { EVENT_DISCRIMINATOR, bytesEqual } from "./discriminators";

/**
 * Anchor `emit!` writes "Program data: <base64>" log lines. The cache needs trade and
 * claim history from events; everything else is read from accounts.
 *
 * Traded  { market, user, outcome: u8, side: TradeSide (u8: 0 Buy, 1 Sell),
 *           shares: u64, amount: u64, q_after: Vec<u64>, pool_after: u64 }
 * Claimed { market, user, outcome: u8, payout: u64 }
 */
export interface TradedEvent {
  market: PublicKey;
  user: PublicKey;
  outcome: number;
  side: "buy" | "sell";
  shares: bigint;
  amount: bigint;
  qAfter: bigint[];
  poolAfter: bigint;
}

export function decodeTraded(data: Uint8Array): TradedEvent | null {
  if (!bytesEqual(data, EVENT_DISCRIMINATOR.Traded)) return null;
  try {
    const r = new BorshReader(data, 8);
    const market = r.pubkey();
    const user = r.pubkey();
    const outcome = r.u8();
    const sideIdx = r.u8();
    if (sideIdx > 1) return null;
    return {
      market,
      user,
      outcome,
      side: sideIdx === 0 ? "buy" : "sell",
      shares: r.u64(),
      amount: r.u64(),
      qAfter: r.vec((x) => x.u64()),
      poolAfter: r.u64(),
    };
  } catch {
    return null;
  }
}

const PREFIX = "Program data: ";

/** Decodes Traded events from a transaction's log messages, in log order. */
export function tradedEventsFromLogs(logs: readonly string[] | null | undefined): TradedEvent[] {
  const out: TradedEvent[] = [];
  for (const line of logs ?? []) {
    if (!line.startsWith(PREFIX)) continue;
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(Buffer.from(line.slice(PREFIX.length), "base64"));
    } catch {
      continue;
    }
    const event = decodeTraded(bytes);
    if (event) out.push(event);
  }
  return out;
}

export interface ClaimedEvent {
  market: PublicKey;
  user: PublicKey;
  outcome: number;
  payout: bigint;
}

export function decodeClaimed(data: Uint8Array): ClaimedEvent | null {
  if (!bytesEqual(data, EVENT_DISCRIMINATOR.Claimed)) return null;
  try {
    const r = new BorshReader(data, 8);
    return { market: r.pubkey(), user: r.pubkey(), outcome: r.u8(), payout: r.u64() };
  } catch {
    return null;
  }
}

export type ProgramEvent = ({ kind: "traded" } & TradedEvent) | ({ kind: "claimed" } & ClaimedEvent);

/** Decodes Traded and Claimed events from a transaction's log messages, in log order. */
export function eventsFromLogs(logs: readonly string[] | null | undefined): ProgramEvent[] {
  const out: ProgramEvent[] = [];
  for (const line of logs ?? []) {
    if (!line.startsWith(PREFIX)) continue;
    const bytes = new Uint8Array(Buffer.from(line.slice(PREFIX.length), "base64"));
    const traded = decodeTraded(bytes);
    if (traded) {
      out.push({ kind: "traded", ...traded });
      continue;
    }
    const claimed = decodeClaimed(bytes);
    if (claimed) out.push({ kind: "claimed", ...claimed });
  }
  return out;
}

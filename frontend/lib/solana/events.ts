import { PublicKey } from "@solana/web3.js";
import { BorshReader } from "./borsh";
import { EVENT_DISCRIMINATOR, bytesEqual } from "./discriminators";

/**
 * Anchor `emit!` writes "Program data: <base64>" log lines. Only `Traded` has a layout
 * fixed by the spec, so it is the only event decoded here; everything else the cache
 * needs is read from accounts.
 *
 * Traded { market: Pubkey, user: Pubkey, outcome: u8, side: Side (u8: 0 Buy, 1 Sell),
 *          shares: u64, amount: u64, q_after: Vec<u64>, pool_after: u64 }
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

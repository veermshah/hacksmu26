import { describe, expect, it } from "vitest";
import { credits, likePattern, summaryFromRow, tradeFromRow, type MarketRow } from "../_shared";
import { eventPnl } from "../leaderboard";
import { historyItemFromRow, positionsFor, splitPositions } from "../portfolio";
import { quoteTrade } from "../../hooks/use-trade";

describe("unit conversion", () => {
  it("converts micro units to whole credits exactly", () => {
    expect(credits("1500000")).toBe(1.5);
    expect(credits(1n)).toBe(0.000001);
    expect(credits("18446744073709551615")).toBeCloseTo(18446744073709.551615, 3);
    expect(credits(null)).toBe(0);
  });

  it("escapes LIKE wildcards and filter separators", () => {
    expect(likePattern("50%_off,(x)")).toBe("%50\\%\\_off  x%");
  });
});

const row: MarketRow = {
  slug: "subs-300",
  address: "Addr",
  question: "Will submissions pass 300?",
  rules: null,
  resolution_source: null,
  outcome_labels: ["Yes", "No"],
  liquidity_b: "100000000",
  q: ["0", "0"],
  prices: ["500000", "500000"],
  pool: "69314719",
  total_volume: "2500000",
  traders: 3,
  close_time: "2027-01-01T00:00:00Z",
  status: "open",
  winning_outcome: null,
  events: { slug: "hackutd" },
};

describe("market mapping", () => {
  it("maps a cache row to whole-credit summary", () => {
    expect(summaryFromRow(row)).toEqual({
      slug: "subs-300",
      question: "Will submissions pass 300?",
      eventSlug: "hackutd",
      status: "open",
      closeTime: "2027-01-01T00:00:00Z",
      outcomes: [
        { index: 0, label: "Yes", price: 0.5 },
        { index: 1, label: "No", price: 0.5 },
      ],
      volume: 2.5,
      traders: 3,
      winningOutcome: null,
    });
  });

  it("drops claims and undated rows from trade lists", () => {
    const base = { signature: "s", event_index: 0, block_time: "2026-12-01T00:00:00Z", market_address: "A", wallet: "W", outcome: 0, shares: "2000000", amount: "1100000", q_after: ["2000000", "0"] };
    expect(tradeFromRow({ ...base, side: "buy" }, "m", null)).toMatchObject({ shares: 2, amount: 1.1, qAfter: [2, 0], side: "buy" });
    expect(tradeFromRow({ ...base, side: "claim" }, "m", null)).toBeNull();
    expect(tradeFromRow({ ...base, side: "sell", block_time: null }, "m", null)).toBeNull();
  });
});

describe("portfolio positions", () => {
  const market = { slug: "m", question: "Q", labels: ["Yes", "No"], status: "open" as const, winningOutcome: null, prices: [0.6, 0.4] };

  it("splits cost basis by shares and values at current price", () => {
    const rows = positionsFor({ marketAddress: "A", shares: [3_000_000n, 1_000_000n], costBasis: 2_000_000n, claimed: false }, market);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ outcome: 0, outcomeLabel: "Yes", shares: 3, costBasis: 1.5, claimable: 0 });
    expect(rows[0].currentValue).toBeCloseTo(1.8, 9);
    expect(rows[1]).toMatchObject({ outcome: 1, shares: 1, costBasis: 0.5 });
  });

  it("reports claimable winnings once resolved", () => {
    const resolved = { ...market, status: "resolved" as const, winningOutcome: 1 };
    const rows = positionsFor({ marketAddress: "A", shares: [3_000_000n, 1_000_000n], costBasis: 2_000_000n, claimed: false }, resolved);
    expect(rows.map((r) => [r.currentValue, r.claimable])).toEqual([[0, 0], [1, 1]]);
    const claimed = positionsFor({ marketAddress: "A", shares: [0n, 1_000_000n], costBasis: 0n, claimed: true }, resolved);
    expect(claimed[0]).toMatchObject({ currentValue: 0, claimable: 0 });
  });
});

describe("portfolio settled positions", () => {
  const resolved = { slug: "m", question: "Q", labels: ["Yes", "No"], status: "resolved" as const, winningOutcome: 1, prices: [0.2, 0.8] };

  it("marks resolved rows as won or lost and records whether they were claimed", () => {
    const open = positionsFor(
      { marketAddress: "A", shares: [1_000_000n, 0n], costBasis: 500_000n, claimed: false },
      { ...resolved, status: "open", winningOutcome: null },
    );
    expect(open[0]).toMatchObject({ won: null, claimed: false });
    const rows = positionsFor({ marketAddress: "A", shares: [3_000_000n, 1_000_000n], costBasis: 2_000_000n, claimed: true }, resolved);
    expect(rows.map((r) => [r.outcomeLabel, r.won, r.claimed])).toEqual([
      ["Yes", false, true],
      ["No", true, true],
    ]);
  });

  it("keeps open, awaiting and unclaimed winners active and moves the rest to settled", () => {
    const base = { marketSlug: "m", question: "Q", outcome: 0, outcomeLabel: "Yes", shares: 1, costBasis: 0.5, currentValue: 0, claimable: 0, claimed: false };
    const openRow = { ...base, marketSlug: "open", status: "open" as const, won: null, currentValue: 0.6 };
    const awaiting = { ...base, marketSlug: "closed", status: "closed" as const, won: null };
    const toClaim = { ...base, marketSlug: "win", status: "resolved" as const, won: true, claimable: 1, currentValue: 1 };
    const claimedWin = { ...base, marketSlug: "won", status: "resolved" as const, won: true, claimed: true };
    const lost = { ...base, marketSlug: "lost", status: "resolved" as const, won: false };
    const { active, settled } = splitPositions([openRow, awaiting, toClaim, claimedWin, lost]);
    expect(active.map((p) => p.marketSlug)).toEqual(["open", "closed", "win"]);
    expect(settled.map((p) => p.marketSlug)).toEqual(["won", "lost"]);
  });
});

describe("portfolio history", () => {
  const info = { slug: "subs-300", question: "Will submissions pass 300?", labels: ["Yes", "No"] };
  const base = { signature: "s", event_index: 0, block_time: "2026-12-01T00:00:00Z", market_address: "A", wallet: "W", outcome: 1, shares: "2000000", amount: "1100000", q_after: ["0", "2000000"] };

  it("keeps buys and sells with the market's question and outcome label", () => {
    expect(historyItemFromRow({ ...base, side: "sell" }, info)).toMatchObject({
      side: "sell",
      marketSlug: "subs-300",
      question: "Will submissions pass 300?",
      outcomeLabel: "No",
      shares: 2,
      amount: 1.1,
    });
  });

  it("includes claims as payouts", () => {
    const claim = historyItemFromRow({ ...base, side: "claim", shares: "3000000", amount: "3000000", q_after: null }, info);
    expect(claim).toMatchObject({ side: "claim", outcome: 1, outcomeLabel: "No", shares: 3, amount: 3, qAfter: [], timestamp: "2026-12-01T00:00:00Z" });
  });

  it("drops undated or unknown rows and falls back to the market address", () => {
    expect(historyItemFromRow({ ...base, side: "claim", block_time: null }, info)).toBeNull();
    expect(historyItemFromRow({ ...base, side: "mint" }, info)).toBeNull();
    expect(historyItemFromRow({ ...base, side: "buy" }, undefined)).toMatchObject({ marketSlug: "A", question: "", outcomeLabel: "Outcome 2" });
  });
});

describe("event leaderboard pnl", () => {
  it("is sells + claims - buys + value held", () => {
    const pnl = eventPnl({
      trades: [
        { wallet: "a", side: "buy", amount: 5_000_000n },
        { wallet: "a", side: "sell", amount: 2_000_000n },
        { wallet: "b", side: "buy", amount: 1_000_000n },
        { wallet: "b", side: "claim", amount: 3_000_000n },
      ],
      holdings: [{ wallet: "a", shares: [4_000_000n, 0n], claimed: false, prices: [0.5, 0.5], status: "open", winningOutcome: null }],
    });
    expect(pnl.get("a")).toBeCloseTo(-1, 9);
    expect(pnl.get("b")).toBeCloseTo(2, 9);
  });
});

describe("quotes in whole credits", () => {
  it("quotes buys and sells from the market's q and b", () => {
    const market = { liquidityB: 100, q: [0, 0] };
    const buy = quoteTrade(market, "buy", 0, 10);
    expect(buy.amount).toBeCloseTo(100 * Math.log((Math.exp(0.1) + 1) / 2), 5);
    expect(buy.newPrice).toBeGreaterThan(0.5);
    expect(buy.maxPayout).toBe(10);
    const sell = quoteTrade({ liquidityB: 100, q: [10, 0] }, "sell", 0, 10);
    expect(sell.amount).toBeLessThanOrEqual(buy.amount);
    expect(() => quoteTrade(market, "sell", 0, 1)).toThrow("InsufficientShares");
  });
});

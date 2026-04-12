import { describe, it, expect } from "vitest";
import {
  normalizeProbabilities,
  impliedOddsFromState,
  updatePricesAfterTrade,
  normalizeOnchainBps,
  formatPercentage,
  toRoundedPercentages,
  formatPercentages,
  PRICE_STEP,
} from "../odds";

// ─── helpers ─────────────────────────────────────────────────────────────────

/** Sum an array of numbers, rounded to avoid floating-point noise. */
const sum = (arr: number[]) =>
  Math.round(arr.reduce((s, v) => s + v, 0) * 1e9) / 1e9;

// ─── normalizeProbabilities ───────────────────────────────────────────────────

describe("normalizeProbabilities", () => {
  it("returns empty array for empty input", () => {
    expect(normalizeProbabilities([])).toEqual([]);
  });

  it("binary market: equal prices → 50 / 50", () => {
    const result = normalizeProbabilities([0.5, 0.5]);
    expect(result).toHaveLength(2);
    expect(result[0]).toBeCloseTo(0.5);
    expect(result[1]).toBeCloseTo(0.5);
    expect(sum(result)).toBe(1);
  });

  it("binary market: unequal prices still sum to 1", () => {
    const result = normalizeProbabilities([0.7, 0.3]);
    expect(sum(result)).toBe(1);
    expect(result[0]).toBeCloseTo(0.7);
    expect(result[1]).toBeCloseTo(0.3);
  });

  it("binary market: both prices drift above 0.5 after symmetric buys", () => {
    // Simulates the original bug: each outcome independently bumped
    const raw = [0.6, 0.6]; // raw sum = 1.2, would show 120% without normalization
    const result = normalizeProbabilities(raw);
    expect(sum(result)).toBe(1);
    expect(result[0]).toBeCloseTo(0.5);
    expect(result[1]).toBeCloseTo(0.5);
  });

  it("multi-outcome market: 4 outcomes always sum to 1", () => {
    const raw = [0.34, 0.22, 0.14, 0.30];
    const result = normalizeProbabilities(raw);
    expect(result).toHaveLength(4);
    expect(sum(result)).toBe(1);
  });

  it("clamps negative values to epsilon — no negative probabilities", () => {
    const result = normalizeProbabilities([-0.1, 0.5]);
    expect(result.every((p) => p >= 0)).toBe(true);
    expect(sum(result)).toBe(1);
  });

  it("single outcome gets 100% probability", () => {
    const result = normalizeProbabilities([0.42]);
    expect(result).toHaveLength(1);
    expect(result[0]).toBeCloseTo(1);
  });

  it("handles all-zero input with uniform fallback", () => {
    const result = normalizeProbabilities([0, 0, 0]);
    expect(result).toHaveLength(3);
    expect(sum(result)).toBe(1);
    result.forEach((p) => expect(p).toBeCloseTo(1 / 3));
  });
});

// ─── impliedOddsFromState ─────────────────────────────────────────────────────

describe("impliedOddsFromState", () => {
  it("normalizes outcome objects correctly", () => {
    const outcomes = [
      { current_price: 0.61 },
      { current_price: 0.39 },
    ];
    const result = impliedOddsFromState(outcomes);
    expect(sum(result)).toBe(1);
    expect(result[0]).toBeCloseTo(0.61);
    expect(result[1]).toBeCloseTo(0.39);
  });

  it("fixes drifted multi-outcome prices", () => {
    // After several independent buys the prices overshot 1.0 total
    const outcomes = [
      { current_price: 0.45 },
      { current_price: 0.40 },
      { current_price: 0.35 },
    ];
    const result = impliedOddsFromState(outcomes);
    expect(sum(result)).toBe(1);
    result.forEach((p) => expect(p).toBeGreaterThan(0));
  });
});

// ─── updatePricesAfterTrade ───────────────────────────────────────────────────

describe("updatePricesAfterTrade", () => {
  it("returns empty array for empty input", () => {
    expect(updatePricesAfterTrade([], 0, 100)).toEqual([]);
  });

  it("binary market: buying YES lowers NO implied probability", () => {
    const rawPrices = [0.5, 0.5];
    const result = updatePricesAfterTrade(rawPrices, 0, 100);
    expect(sum(result)).toBe(1);
    expect(result[0]).toBeGreaterThan(0.5); // YES went up
    expect(result[1]).toBeLessThan(0.5);    // NO went down
  });

  it("result always sums to 1 after repeated buys on one outcome", () => {
    let prices = [0.5, 0.5];
    for (let i = 0; i < 50; i++) {
      prices = updatePricesAfterTrade(prices, 0, 200);
      expect(sum(prices)).toBe(1);
    }
  });

  it("result always sums to 1 after buys across multiple outcomes", () => {
    let prices = [0.25, 0.25, 0.25, 0.25];
    const indices = [0, 1, 2, 3, 0, 2, 1, 3];
    for (const idx of indices) {
      prices = updatePricesAfterTrade(prices, idx, 500);
      expect(sum(prices)).toBe(1);
    }
  });

  it("no outcome drops to zero or goes negative", () => {
    let prices = [0.5, 0.5];
    for (let i = 0; i < 200; i++) {
      prices = updatePricesAfterTrade(prices, 0, 1000);
    }
    prices.forEach((p) => expect(p).toBeGreaterThan(0));
    expect(sum(prices)).toBe(1);
  });

  it("respects PRICE_STEP constant for a single share", () => {
    const before = [0.5, 0.5];
    const after = updatePricesAfterTrade(before, 0, 1);
    // Traded outcome raw price became 0.5 + 1 * PRICE_STEP
    // Other outcome stayed 0.5
    const rawTraded = 0.5 + PRICE_STEP;
    const rawOther = 0.5;
    const expectedTraded = rawTraded / (rawTraded + rawOther);
    expect(after[0]).toBeCloseTo(expectedTraded);
  });
});

// ─── normalizeOnchainBps ──────────────────────────────────────────────────────

describe("normalizeOnchainBps", () => {
  it("converts BPS weights to normalized probabilities", () => {
    // Two outcomes at 5000 BPS each (equal) → 50/50
    const result = normalizeOnchainBps([5000, 5000]);
    expect(result[0]).toBeCloseTo(0.5);
    expect(sum(result)).toBe(1);
  });

  it("handles asymmetric BPS values", () => {
    const result = normalizeOnchainBps([7500, 2500]);
    expect(result[0]).toBeCloseTo(0.75);
    expect(result[1]).toBeCloseTo(0.25);
    expect(sum(result)).toBe(1);
  });

  it("multi-outcome on-chain normalization", () => {
    const bps = [5150, 5000, 5075, 5225]; // after different trade volumes
    const result = normalizeOnchainBps(bps);
    expect(result).toHaveLength(4);
    expect(sum(result)).toBe(1);
    result.forEach((p) => expect(p).toBeGreaterThan(0));
  });
});

// ─── formatPercentage ────────────────────────────────────────────────────────

describe("formatPercentage", () => {
  it("formats 0.5 as '50%'", () => {
    expect(formatPercentage(0.5)).toBe("50%");
  });

  it("rounds 0.333 to '33%'", () => {
    expect(formatPercentage(1 / 3)).toBe("33%");
  });

  it("rounds 0.666 to '67%'", () => {
    expect(formatPercentage(2 / 3)).toBe("67%");
  });

  it("clamps values above 1 to 100%", () => {
    expect(formatPercentage(1.5)).toBe("100%");
  });

  it("clamps negative values to 0%", () => {
    expect(formatPercentage(-0.2)).toBe("0%");
  });

  it("formats 0 as '0%'", () => {
    expect(formatPercentage(0)).toBe("0%");
  });

  it("formats 1 as '100%'", () => {
    expect(formatPercentage(1)).toBe("100%");
  });
});

// ─── toRoundedPercentages ────────────────────────────────────────────────────

describe("toRoundedPercentages", () => {
  it("returns empty array for empty input", () => {
    expect(toRoundedPercentages([])).toEqual([]);
  });

  it("binary 50/50 → [50, 50]", () => {
    expect(toRoundedPercentages([0.5, 0.5])).toEqual([50, 50]);
  });

  it("sums exactly to 100 for 1/3 split", () => {
    const result = toRoundedPercentages([1 / 3, 1 / 3, 1 / 3]);
    expect(result.reduce((s, v) => s + v, 0)).toBe(100);
  });

  it("sums exactly to 100 for 4-way split", () => {
    const result = toRoundedPercentages([0.25, 0.25, 0.25, 0.25]);
    expect(result.reduce((s, v) => s + v, 0)).toBe(100);
  });

  it("sums exactly to 100 for asymmetric 5-way split", () => {
    const probs = normalizeProbabilities([0.4, 0.2, 0.15, 0.15, 0.1]);
    const result = toRoundedPercentages(probs);
    expect(result.reduce((s, v) => s + v, 0)).toBe(100);
  });

  it("rounding edge case: 0.1 repeated × 10 sums to 100", () => {
    const probs = Array(10).fill(0.1);
    const result = toRoundedPercentages(probs);
    expect(result.reduce((s, v) => s + v, 0)).toBe(100);
  });

  it("all integers are non-negative", () => {
    const probs = normalizeProbabilities([0.34, 0.22, 0.14, 0.30]);
    const result = toRoundedPercentages(probs);
    result.forEach((p) => expect(p).toBeGreaterThanOrEqual(0));
  });
});

// ─── formatPercentages ───────────────────────────────────────────────────────

describe("formatPercentages", () => {
  it("formats a binary market as percentage strings that sum to 100%", () => {
    const result = formatPercentages([0.61, 0.39]);
    expect(result).toHaveLength(2);
    const total = result
      .map((s) => parseInt(s, 10))
      .reduce((a, b) => a + b, 0);
    expect(total).toBe(100);
  });

  it("returns '%'-suffixed strings", () => {
    const result = formatPercentages([0.5, 0.5]);
    result.forEach((s) => expect(s).toMatch(/^\d+%$/));
  });
});

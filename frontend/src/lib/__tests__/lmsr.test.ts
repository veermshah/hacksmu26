import { describe, expect, it } from "vitest";
import {
  LN2,
  SCALE,
  expFp,
  lnFp,
  maxLoss,
  prices,
  pricesFp,
  quoteBuy,
  quoteSell,
  sharesForBudget,
} from "../lmsr";

const CREDIT = 1_000_000n;

// Small deterministic PRNG so property tests are reproducible.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function near(actual: bigint, expected: number, tolerance: number) {
  expect(Math.abs(Number(actual) / Number(SCALE) - expected)).toBeLessThan(tolerance);
}

describe("fixed-point helpers", () => {
  it("expFp matches Math.exp", () => {
    for (const x of [0, -0.1, -0.5, -1, -2.5, -7, -15, -25]) {
      near(expFp(BigInt(Math.round(x * 1e12))), Math.exp(x), 1e-9);
    }
    expect(expFp(0n)).toBe(SCALE);
    expect(expFp(-100n * SCALE)).toBe(0n);
  });

  it("lnFp matches Math.log", () => {
    for (const s of [1, 1.0001, 1.5, 2, 3, 7.25, 8, 100, 12345.678]) {
      near(lnFp(BigInt(Math.round(s * 1e12))), Math.log(s), 1e-9);
    }
    expect(lnFp(SCALE)).toBe(0n);
    expect(lnFp(2n * SCALE)).toBe(LN2);
  });

  it("rejects out-of-domain inputs", () => {
    expect(() => expFp(1n)).toThrow();
    expect(() => lnFp(SCALE - 1n)).toThrow();
  });
});

describe("prices", () => {
  it("start uniform", () => {
    expect(prices([0n, 0n], 100n * CREDIT)).toEqual([0.5, 0.5]);
    const p = prices([0n, 0n, 0n, 0n], 100n * CREDIT);
    for (const v of p) expect(v).toBeCloseTo(0.25, 9);
  });

  it("sum to ~1 for random states", () => {
    const r = rng(7);
    for (let t = 0; t < 200; t++) {
      const n = 2 + Math.floor(r() * 7);
      const b = BigInt(1 + Math.floor(r() * 5000)) * CREDIT;
      const q = Array.from({ length: n }, () => BigInt(Math.floor(r() * 20000)) * CREDIT);
      const total = pricesFp(q, b).reduce((a, v) => a + v, 0n);
      // each price truncates by < 1 ulp, plus exp error
      expect(Number(SCALE - total)).toBeGreaterThanOrEqual(-n);
      expect(Number(SCALE - total)).toBeLessThan(1e4);
    }
  });

  it("move toward the bought outcome", () => {
    const b = 100n * CREDIT;
    const [p0] = prices([50n * CREDIT, 0n], b);
    expect(p0).toBeGreaterThan(0.5);
    expect(p0).toBeCloseTo(Math.exp(0.5) / (Math.exp(0.5) + 1), 9);
  });
});

describe("quotes", () => {
  it("match the closed form", () => {
    const b = 100n * CREDIT;
    const cost = quoteBuy([0n, 0n], b, 0, 10n * CREDIT);
    const expected = 100 * Math.log((Math.exp(0.1) + 1) / 2);
    expect(Math.abs(Number(cost) / 1e6 - expected)).toBeLessThan(1e-6);
  });

  it("cost is never below shares * starting price and never above shares", () => {
    const b = 50n * CREDIT;
    const cost = quoteBuy([0n, 0n, 0n], b, 1, 30n * CREDIT);
    expect(cost).toBeGreaterThan(10n * CREDIT);
    expect(cost).toBeLessThan(30n * CREDIT);
  });

  it("zero shares cost nothing", () => {
    expect(quoteBuy([0n, 0n], CREDIT, 0, 0n)).toBe(0n);
    expect(quoteSell([5n, 0n], CREDIT, 0, 0n)).toBe(0n);
  });

  it("selling more than the market holds throws", () => {
    expect(() => quoteSell([5n, 0n], CREDIT, 0, 6n)).toThrow();
    expect(() => quoteBuy([0n, 0n], CREDIT, 2, 1n)).toThrow();
  });

  it("round-trip buy then sell never profits", () => {
    const r = rng(42);
    for (let t = 0; t < 300; t++) {
      const n = 2 + Math.floor(r() * 7);
      const b = BigInt(1 + Math.floor(r() * 1_000_000_000));
      const q = Array.from({ length: n }, () => BigInt(Math.floor(r() * 2_000_000_000)));
      const i = Math.floor(r() * n);
      const d = BigInt(1 + Math.floor(r() * 500_000_000));
      const cost = quoteBuy(q, b, i, d);
      const after = [...q];
      after[i] += d;
      const proceeds = quoteSell(after, b, i, d);
      expect(proceeds).toBeLessThanOrEqual(cost);
    }
  });

  it("splitting a buy never costs less than one buy", () => {
    const r = rng(3);
    for (let t = 0; t < 100; t++) {
      const b = BigInt(1 + Math.floor(r() * 500)) * CREDIT;
      const q = [BigInt(Math.floor(r() * 1e9)), BigInt(Math.floor(r() * 1e9))];
      const d1 = BigInt(1 + Math.floor(r() * 1e8));
      const d2 = BigInt(1 + Math.floor(r() * 1e8));
      const whole = quoteBuy(q, b, 0, d1 + d2);
      const first = quoteBuy(q, b, 0, d1);
      const second = quoteBuy([q[0] + d1, q[1]], b, 0, d2);
      expect(first + second).toBeGreaterThanOrEqual(whole);
    }
  });
});

describe("maxLoss and budget", () => {
  it("maxLoss is ceil(b ln n)", () => {
    expect(Number(maxLoss(100n * CREDIT, 2)) / 1e6).toBeCloseTo(100 * Math.log(2), 5);
    expect(Number(maxLoss(10n * CREDIT, 5)) / 1e6).toBeCloseTo(10 * Math.log(5), 5);
  });

  it("sharesForBudget returns the largest affordable amount", () => {
    const q = [3n * CREDIT, 1n * CREDIT, 0n];
    const b = 20n * CREDIT;
    const budget = 7n * CREDIT;
    const d = sharesForBudget(q, b, 2, budget);
    expect(quoteBuy(q, b, 2, d)).toBeLessThanOrEqual(budget);
    expect(quoteBuy(q, b, 2, d + 1n)).toBeGreaterThan(budget);
  });
});

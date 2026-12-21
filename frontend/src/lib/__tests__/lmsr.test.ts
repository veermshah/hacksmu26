import { describe, expect, it } from "vitest";
import {
  LmsrError,
  SCALE,
  buyCost,
  expNeg,
  lnFp,
  prices,
  pricesMicro,
  quoteBuy,
  quoteSell,
  sellProceeds,
  sharesForBudget,
  subsidy,
} from "../lmsr";

const CREDIT = 1_000_000n;
const U64_MAX = 0xffff_ffff_ffff_ffffn;

// Small deterministic PRNG so property tests are reproducible.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const f = (x: bigint) => Number(x) / Number(SCALE);

describe("fixed-point helpers (mirrors lmsr.rs tests)", () => {
  it("expNeg matches Math.exp and is monotone", () => {
    expect(expNeg(0n)).toBe(SCALE);
    let prev = SCALE;
    for (let i = 0; i < 4000; i++) {
      const x = BigInt(i) * 7_919_000_000n;
      const got = expNeg(x);
      expect(Math.abs(f(got) - Math.exp(-f(x)))).toBeLessThan(1.5e-12);
      expect(got <= prev).toBe(true);
      prev = got;
    }
    expect(expNeg(100n * SCALE)).toBe(0n);
  });

  it("lnFp matches Math.log and is non-negative", () => {
    expect(lnFp(SCALE)).toBe(0n);
    for (let i = 0; i < 5000; i++) {
      const y = SCALE + BigInt(i) * 1_399_000_001n;
      const got = lnFp(y);
      expect(got >= 0n).toBe(true);
      expect(Math.abs(f(got) - Math.log(f(y)))).toBeLessThan(2e-12);
    }
    expect(() => lnFp(SCALE - 1n)).toThrow(LmsrError);
  });
});

describe("prices", () => {
  it("start uniform", () => {
    expect(pricesMicro(100n * CREDIT, [5n, 5n])).toEqual([500_000n, 500_000n]);
    for (const p of prices(100n * CREDIT, [0n, 0n, 0n, 0n])) expect(p).toBeCloseTo(0.25, 5);
  });

  it("sum to ~1 and follow softmax", () => {
    const b = 100_000_000n;
    const q = [250_000_000n, 40_000_000n, 0n];
    const p = pricesMicro(b, q);
    const total = p.reduce((a, v) => a + v, 0n);
    expect(total >= 999_997n && total <= 1_000_000n).toBe(true);
    const zs = q.map((x) => Math.exp(Number(x) / Number(b)));
    const z = zs.reduce((a, v) => a + v, 0);
    p.forEach((pi, i) => expect(Math.abs(Number(pi) - (zs[i] / z) * 1e6)).toBeLessThanOrEqual(1));
  });

  it("sum to ~1 for random states", () => {
    const r = rng(7);
    for (let t = 0; t < 200; t++) {
      const n = 2 + Math.floor(r() * 7);
      const b = BigInt(1 + Math.floor(r() * 5000)) * CREDIT;
      const q = Array.from({ length: n }, () => BigInt(Math.floor(r() * 20000)) * CREDIT);
      const total = pricesMicro(b, q).reduce((a, v) => a + v, 0n);
      expect(total <= 1_000_000n && total >= 1_000_000n - BigInt(n)).toBe(true);
    }
  });
});

describe("quotes", () => {
  it("match the closed form", () => {
    const b = 100_000_000n;
    const d = 50_000_000n;
    const cost = buyCost(b, [0n, 0n], 0, d);
    const want = Number(b) * Math.log((Math.exp(Number(d) / Number(b)) + 1) / 2);
    expect(Math.abs(Number(cost) - want)).toBeLessThanOrEqual(2);
  });

  it("cost is at least 1 and errors match the program", () => {
    expect(buyCost(100n * CREDIT, [0n, 0n], 0, 1n)).toBe(1n);
    expect(() => buyCost(0n, [0n, 0n], 0, 1n)).toThrow("ZeroAmount");
    expect(() => buyCost(1n, [0n], 0, 1n)).toThrow("InvalidOutcomeCount");
    expect(() => buyCost(1n, Array(9).fill(0n), 0, 1n)).toThrow("InvalidOutcomeCount");
    expect(() => buyCost(1n, [0n, 0n], 2, 1n)).toThrow("InvalidOutcome");
    expect(() => buyCost(1n, [0n, 0n], 0, 0n)).toThrow("ZeroAmount");
    expect(() => buyCost(1n, [U64_MAX, 0n], 0, 1n)).toThrow("MathOverflow");
    expect(() => sellProceeds(1n, [5n, 0n], 0, 6n)).toThrow("InsufficientShares");
  });

  it("zero-share quotes are 0", () => {
    expect(quoteBuy(CREDIT, [0n, 0n], 0, 0n)).toBe(0n);
    expect(quoteSell(CREDIT, [5n, 0n], 0, 0n)).toBe(0n);
  });

  it("round-trip buy then sell never profits", () => {
    const r = rng(42);
    for (let t = 0; t < 300; t++) {
      const n = 2 + Math.floor(r() * 7);
      const b = BigInt(1 + Math.floor(r() * 1_000_000_000));
      const q = Array.from({ length: n }, () => BigInt(Math.floor(r() * 2_000_000_000)));
      const i = Math.floor(r() * n);
      const d = BigInt(1 + Math.floor(r() * 500_000_000));
      const cost = buyCost(b, q, i, d);
      const after = [...q];
      after[i] += d;
      expect(sellProceeds(b, after, i, d) <= cost).toBe(true);
    }
  });

  it("splitting a buy never costs less than one buy", () => {
    const r = rng(3);
    for (let t = 0; t < 100; t++) {
      const b = BigInt(1 + Math.floor(r() * 500)) * CREDIT;
      const q = [BigInt(Math.floor(r() * 1e9)), BigInt(Math.floor(r() * 1e9))];
      const d1 = BigInt(1 + Math.floor(r() * 1e8));
      const d2 = BigInt(1 + Math.floor(r() * 1e8));
      const whole = buyCost(b, q, 0, d1 + d2);
      const split = buyCost(b, q, 0, d1) + buyCost(b, [q[0] + d1, q[1]], 0, d2);
      expect(split >= whole).toBe(true);
    }
  });

  it("extreme values do not overflow", () => {
    expect(() => buyCost(U64_MAX, [U64_MAX - 1n, 0n], 1, U64_MAX / 2n)).not.toThrow();
  });
});

describe("subsidy and budget", () => {
  it("subsidy is ceil(b ln n)", () => {
    for (let n = 2; n <= 8; n++) {
      for (const b of [1n, 7n, 1_000_000n, 50_000_000n, 123_456_789n, 1_000_000_000_000n]) {
        const s = Number(subsidy(b, n));
        const want = Number(b) * Math.log(n);
        expect(Math.abs(s - want)).toBeLessThanOrEqual(1 + want * 1e-10);
      }
    }
  });

  it("sharesForBudget returns the largest affordable amount", () => {
    const q = [3n * CREDIT, 1n * CREDIT, 0n];
    const b = 20n * CREDIT;
    const budget = 7n * CREDIT;
    const d = sharesForBudget(b, q, 2, budget);
    expect(buyCost(b, q, 2, d) <= budget).toBe(true);
    expect(buyCost(b, q, 2, d + 1n) > budget).toBe(true);
  });
});

/**
 * LMSR pricing in exact integer math, mirrored by programs/hack_odds/src/lmsr.rs.
 *
 * Units (spec "Units"): credits and shares are both 6-decimal integers
 * (micro-credits / micro-shares). `b` is the liquidity parameter in micro-credits.
 *
 * Internals use fixed point with SCALE = 1e12 (i128 in Rust, bigint here):
 *   x_i   = floor(q_i * SCALE / b)                       (q_i / b in fixed point)
 *   m     = max_i x_i
 *   S     = sum_i expFp(x_i - m)                          (every argument <= 0, so S in [SCALE, n*SCALE])
 *   Cfp   = b * (m + lnFp(S))                             (C(q) in micro-credits * SCALE)
 *   cost(buy d of i)      = ceil((Cfp(q + d e_i) - Cfp(q)) / SCALE)
 *   proceeds(sell d of i) = floor((Cfp(q) - Cfp(q - d e_i)) / SCALE)
 *   price_i (fixed)       = floor(expFp(x_i - m) * SCALE / S)
 *
 * expFp(x), x <= 0: 0 when x < -EXP_CUTOFF; else k = floor(-x / LN2), r = x + k*LN2 in (-LN2, 0],
 *   exp(r) by Taylor series (term_{i} = trunc(term_{i-1} * r / (i * SCALE)), stop at term == 0),
 *   result = exp(r) >> k.
 * lnFp(s), s >= SCALE: k = bitlen(floor(s / SCALE)) - 1, y = s >> k in [SCALE, 2*SCALE),
 *   z = floor((y - SCALE) * SCALE / (y + SCALE)), ln(y) = 2 * sum_{j>=0} z^(2j+1) / (2j+1)
 *   (each power truncated to SCALE after multiplying, stop at term == 0), result = k*LN2 + ln(y).
 *
 * Integer division truncates toward zero (Rust i128 `/` and JS bigint `/` agree).
 * Because buy cost and sell proceeds come from the same Cfp difference with opposite
 * rounding, buying then selling the same shares can never return more than it cost.
 */

export const SCALE = 1_000_000_000_000n;
/** ln(2) * 1e12, rounded to nearest. */
export const LN2 = 693_147_180_560n;
/** exp(-30) * 1e12 is about 0.09, so anything below this underflows to 0. */
export const EXP_CUTOFF = 30n * SCALE;
export const MICRO = 1_000_000n;

function maxOf(values: readonly bigint[]): bigint {
  let m = values[0];
  for (const v of values) if (v > m) m = v;
  return m;
}

function ceilDiv(a: bigint, b: bigint): bigint {
  if (a <= 0n) return -((-a) / b);
  return (a + b - 1n) / b;
}

function bitLength(n: bigint): number {
  return n === 0n ? 0 : n.toString(2).length;
}

/** exp(x / SCALE) * SCALE for x <= 0. */
export function expFp(x: bigint): bigint {
  if (x > 0n) throw new RangeError("expFp expects a non-positive argument");
  if (x < -EXP_CUTOFF) return 0n;
  const k = -x / LN2; // floor, since -x >= 0
  const r = x + k * LN2; // (-LN2, 0]
  let term = SCALE;
  let sum = SCALE;
  for (let i = 1n; ; i++) {
    term = (term * r) / (i * SCALE);
    if (term === 0n) break;
    sum += term;
  }
  return sum >> k;
}

/** ln(s / SCALE) * SCALE for s >= SCALE. */
export function lnFp(s: bigint): bigint {
  if (s < SCALE) throw new RangeError("lnFp expects an argument >= SCALE");
  const k = BigInt(bitLength(s / SCALE) - 1);
  const y = s >> k;
  const z = ((y - SCALE) * SCALE) / (y + SCALE);
  const z2 = (z * z) / SCALE;
  let term = z;
  let sum = 0n;
  for (let n = 1n; term !== 0n; n += 2n) {
    sum += term / n;
    term = (term * z2) / SCALE;
  }
  return k * LN2 + 2n * sum;
}

function assertState(q: readonly bigint[], b: bigint) {
  if (b <= 0n) throw new RangeError("liquidity b must be positive");
  if (q.length < 2) throw new RangeError("a market needs at least 2 outcomes");
  for (const v of q) if (v < 0n) throw new RangeError("q must be non-negative");
}

function exponents(q: readonly bigint[], b: bigint) {
  const x = q.map((qi) => (qi * SCALE) / b);
  const m = maxOf(x);
  const e = x.map((xi) => expFp(xi - m));
  const sum = e.reduce((a, v) => a + v, 0n);
  return { m, e, sum };
}

/** C(q) in micro-credits scaled by SCALE. */
export function costFunctionFp(q: readonly bigint[], b: bigint): bigint {
  assertState(q, b);
  const { m, sum } = exponents(q, b);
  return b * (m + lnFp(sum));
}

function withDelta(q: readonly bigint[], outcome: number, delta: bigint): bigint[] {
  if (!Number.isInteger(outcome) || outcome < 0 || outcome >= q.length) {
    throw new RangeError("invalid outcome");
  }
  const next = [...q];
  next[outcome] += delta;
  if (next[outcome] < 0n) throw new RangeError("insufficient shares in market");
  return next;
}

/** Micro-credits charged to buy `shares` micro-shares of `outcome` (rounded up). */
export function quoteBuy(q: readonly bigint[], b: bigint, outcome: number, shares: bigint): bigint {
  if (shares <= 0n) return 0n;
  const before = costFunctionFp(q, b);
  const after = costFunctionFp(withDelta(q, outcome, shares), b);
  const cost = ceilDiv(after - before, SCALE);
  return cost < 0n ? 0n : cost;
}

/** Micro-credits paid out for selling `shares` micro-shares of `outcome` (rounded down). */
export function quoteSell(q: readonly bigint[], b: bigint, outcome: number, shares: bigint): bigint {
  if (shares <= 0n) return 0n;
  const before = costFunctionFp(q, b);
  const after = costFunctionFp(withDelta(q, outcome, -shares), b);
  const proceeds = (before - after) / SCALE;
  return proceeds < 0n ? 0n : proceeds;
}

/** Prices as fixed-point values (SCALE = 1.0). */
export function pricesFp(q: readonly bigint[], b: bigint): bigint[] {
  assertState(q, b);
  const { e, sum } = exponents(q, b);
  return e.map((ei) => (ei * SCALE) / sum);
}

/** Prices as floats in [0, 1] for display. */
export function prices(q: readonly bigint[], b: bigint): number[] {
  return pricesFp(q, b).map((p) => Number(p) / Number(SCALE));
}

/** House subsidy funded at market creation: ceil(b * ln n) micro-credits. */
export function maxLoss(b: bigint, outcomeCount: number): bigint {
  if (outcomeCount < 2) throw new RangeError("a market needs at least 2 outcomes");
  return ceilDiv(b * lnFp(BigInt(outcomeCount) * SCALE), SCALE);
}

/**
 * Largest number of micro-shares of `outcome` whose buy cost fits in `budget` micro-credits.
 * Useful for "spend X credits" inputs.
 */
export function sharesForBudget(q: readonly bigint[], b: bigint, outcome: number, budget: bigint): bigint {
  if (budget <= 0n) return 0n;
  let lo = 0n;
  // cost(d) >= d - b*ln(n) - 1, so d never exceeds budget + maxLoss + 1.
  let hi = budget + maxLoss(b, q.length) + 1n;
  while (lo < hi) {
    const mid = (lo + hi + 1n) / 2n;
    if (quoteBuy(q, b, outcome, mid) <= budget) lo = mid;
    else hi = mid - 1n;
  }
  return lo;
}

/** Average price per share in [0, 1] for a quote, for display. */
export function averagePrice(amount: bigint, shares: bigint): number {
  if (shares <= 0n) return 0;
  return Number((amount * SCALE) / shares) / Number(SCALE);
}

export function toMicro(units: number): bigint {
  if (!Number.isFinite(units) || units < 0) throw new RangeError("amount must be a non-negative number");
  return BigInt(Math.round(units * 1_000_000));
}

export function fromMicro(micro: bigint): number {
  return Number(micro) / 1_000_000;
}

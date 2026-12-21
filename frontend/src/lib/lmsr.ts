/**
 * LMSR pricing in exact integer math: a line-for-line port of
 * contracts/programs/hack_odds/src/lmsr.rs, checked against docs/lmsr-vectors.json.
 *
 * Units (spec "Units"): credits and shares are 6-decimal integers (micro-credits /
 * micro-shares). `b` is the liquidity parameter in micro-credits. Fixed-point values
 * (`*_fp`) use SCALE = 1e12; exp/ln internals run at HP = 1e18.
 *
 *   m       = max_i q_i
 *   S       = sum_i expNeg((m - q_i) * SCALE / b)          (S in [SCALE, n*SCALE])
 *   costFp  = m * SCALE + b * lnFp(S)                       (C(q) in micro-credits * SCALE)
 *   buy     = max(1, ceil((costFp(q + d e_i) - costFp(q)) / SCALE))
 *   sell    = floor((costFp(q) - costFp(q - d e_i)) / SCALE), 0 if negative
 *   price_i = expNeg((m - q_i) * SCALE / b) * SCALE / S     (fixed point)
 *   subsidy = ceil(costFp(0) / SCALE) = ceil(b ln n)
 *
 * Integer division truncates toward zero (Rust i128 `/` and JS bigint `/` agree).
 * Buy cost and sell proceeds come from the same costFp difference with opposite rounding,
 * so buying then selling the same shares never returns more than it cost.
 */

export const SCALE = 1_000_000_000_000n;
export const HP = 1_000_000_000_000_000_000n;
const HP_PER_SCALE = 1_000_000n;
export const LN2_HP = 693_147_180_559_945_309n;
export const EXP_MAX_HALVINGS = 40n;
export const MICRO = 1_000_000n;
export const MIN_OUTCOMES = 2;
export const MAX_OUTCOMES = 8;
const U64_MAX = 0xffff_ffff_ffff_ffffn;
const I128_MAX = (1n << 127n) - 1n;

export class LmsrError extends Error {
  constructor(
    public readonly code: "ZeroAmount" | "InvalidOutcomeCount" | "InvalidOutcome" | "InsufficientShares" | "MathOverflow",
  ) {
    super(code);
    this.name = "LmsrError";
  }
}

/** exp(-x) in fixed point (SCALE) for x >= 0 (x in fixed point). */
export function expNeg(x: bigint): bigint {
  if (x <= 0n) return SCALE;
  if (x >= 64n * SCALE) return 0n;
  const xh = x * HP_PER_SCALE;
  const k = xh / LN2_HP;
  if (k > EXP_MAX_HALVINGS) return 0n;
  const r = xh - k * LN2_HP;
  let sum = HP;
  let term = HP;
  for (let n = 1n; ; n++) {
    term = (term * r) / (n * HP);
    if (term === 0n) break;
    if (n % 2n === 1n) sum -= term;
    else sum += term;
  }
  return (sum >> k) / HP_PER_SCALE;
}

/** ln(y) in fixed point (SCALE) for y >= SCALE. */
export function lnFp(y: bigint): bigint {
  if (y < SCALE) throw new LmsrError("MathOverflow");
  let k = 0n;
  while (y >> (k + 1n) >= SCALE) k++;
  const mh = (y * HP_PER_SCALE) >> k;
  const z = ((mh - HP) * HP) / (mh + HP);
  const z2 = (z * z) / HP;
  let power = z;
  let series = 0n;
  for (let j = 0n; ; j++) {
    const term = power / (2n * j + 1n);
    if (term === 0n) break;
    series += term;
    power = (power * z2) / HP;
  }
  return (k * LN2_HP + 2n * series) / HP_PER_SCALE;
}

function validate(b: bigint, q: readonly bigint[]) {
  if (b <= 0n) throw new LmsrError("ZeroAmount");
  if (q.length < MIN_OUTCOMES || q.length > MAX_OUTCOMES) throw new LmsrError("InvalidOutcomeCount");
}

function sumExp(b: bigint, q: readonly bigint[]): { m: bigint; s: bigint } {
  let m = 0n;
  for (const qi of q) if (qi > m) m = qi;
  let s = 0n;
  for (const qi of q) s += expNeg(((m - qi) * SCALE) / b);
  return { m, s };
}

function checkI128(x: bigint): bigint {
  if (x > I128_MAX || x < -I128_MAX - 1n) throw new LmsrError("MathOverflow");
  return x;
}

function toU64(x: bigint): bigint {
  if (x < 0n || x > U64_MAX) throw new LmsrError("MathOverflow");
  return x;
}

function ceilDivScale(x: bigint): bigint {
  return x <= 0n ? -(-x / SCALE) : (x + SCALE - 1n) / SCALE;
}

/** C(q) in micro-credits * SCALE. */
export function costFp(b: bigint, q: readonly bigint[]): bigint {
  validate(b, q);
  const { m, s } = sumExp(b, q);
  const lnS = lnFp(s);
  return checkI128(checkI128(m * SCALE) + checkI128(b * lnS));
}

/** House subsidy funded at market creation: ceil(b * ln n) micro-credits. */
export function subsidy(b: bigint, outcomes: number): bigint {
  const c = ceilDivScale(costFp(b, Array.from({ length: outcomes }, () => 0n)));
  return toU64(c > 0n ? c : 0n);
}

function checkOutcome(q: readonly bigint[], outcome: number) {
  if (!Number.isInteger(outcome) || outcome < 0 || outcome >= q.length) throw new LmsrError("InvalidOutcome");
}

/** Micro-credits charged to buy `shares` micro-shares of `outcome` (rounded up, at least 1). */
export function buyCost(b: bigint, q: readonly bigint[], outcome: number, shares: bigint): bigint {
  validate(b, q);
  checkOutcome(q, outcome);
  if (shares <= 0n) throw new LmsrError("ZeroAmount");
  const before = costFp(b, q);
  const afterQ = [...q];
  afterQ[outcome] = q[outcome] + shares;
  if (afterQ[outcome] > U64_MAX) throw new LmsrError("MathOverflow");
  const after = costFp(b, afterQ);
  const c = ceilDivScale(after - before);
  return toU64(c > 1n ? c : 1n);
}

/** Micro-credits paid for selling `shares` micro-shares of `outcome` (rounded down). */
export function sellProceeds(b: bigint, q: readonly bigint[], outcome: number, shares: bigint): bigint {
  validate(b, q);
  checkOutcome(q, outcome);
  if (shares <= 0n) throw new LmsrError("ZeroAmount");
  if (q[outcome] < shares) throw new LmsrError("InsufficientShares");
  const before = costFp(b, q);
  const afterQ = [...q];
  afterQ[outcome] -= shares;
  const diff = before - costFp(b, afterQ);
  return toU64(diff <= 0n ? 0n : diff / SCALE);
}

/** Price of `outcome` in fixed point (SCALE = 1.0), rounded down. */
export function priceFp(b: bigint, q: readonly bigint[], outcome: number): bigint {
  validate(b, q);
  checkOutcome(q, outcome);
  const { m, s } = sumExp(b, q);
  return (expNeg(((m - q[outcome]) * SCALE) / b) * SCALE) / s;
}

/** All prices in micro (1_000_000 = 1.0), rounded down, exactly as the program computes them. */
export function pricesMicro(b: bigint, q: readonly bigint[]): bigint[] {
  return q.map((_, i) => toU64((priceFp(b, q, i) * MICRO) / SCALE));
}

/** Prices as floats in [0, 1] for display. */
export function prices(b: bigint, q: readonly bigint[]): number[] {
  return pricesMicro(b, q).map((p) => Number(p) / 1_000_000);
}

/** Like buyCost but returns 0 for zero shares instead of throwing (handy for live quotes). */
export function quoteBuy(b: bigint, q: readonly bigint[], outcome: number, shares: bigint): bigint {
  return shares <= 0n ? 0n : buyCost(b, q, outcome, shares);
}

/** Like sellProceeds but returns 0 for zero shares instead of throwing. */
export function quoteSell(b: bigint, q: readonly bigint[], outcome: number, shares: bigint): bigint {
  return shares <= 0n ? 0n : sellProceeds(b, q, outcome, shares);
}

/**
 * Largest number of micro-shares of `outcome` whose buy cost fits in `budget`
 * micro-credits (for "spend X credits" inputs).
 */
export function sharesForBudget(b: bigint, q: readonly bigint[], outcome: number, budget: bigint): bigint {
  validate(b, q);
  checkOutcome(q, outcome);
  if (budget <= 0n) return 0n;
  let lo = 0n;
  // cost(d) >= d - b ln n, so d never exceeds budget + subsidy + 1.
  let hi = budget + subsidy(b, q.length) + 1n;
  if (hi > U64_MAX - q[outcome]) hi = U64_MAX - q[outcome];
  while (lo < hi) {
    const mid = (lo + hi + 1n) / 2n;
    if (buyCost(b, q, outcome, mid) <= budget) lo = mid;
    else hi = mid - 1n;
  }
  return lo;
}

/** Average price per share in [0, 1] for a quote, for display. */
export function averagePrice(amount: bigint, shares: bigint): number {
  if (shares <= 0n) return 0;
  return Number((amount * MICRO) / shares) / 1_000_000;
}

/** Credits (number) to micro-units. */
export function toMicro(units: number): bigint {
  if (!Number.isFinite(units) || units < 0) throw new RangeError("amount must be a non-negative number");
  return BigInt(Math.round(units * 1_000_000));
}

/** Micro-units to credits (number) for display. */
export function fromMicro(micro: bigint | string | number): number {
  return Number(BigInt(micro)) / 1_000_000;
}

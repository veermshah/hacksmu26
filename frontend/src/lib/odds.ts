/**
 * odds.ts — Market probability utilities
 *
 * Separation of concerns:
 *   - Internal pricing/state uses raw weights (current_price fields, on-chain BPS)
 *   - Display uses normalized probabilities that always sum to 1 (100%)
 *
 * Rule: Never display raw prices directly. Always normalize first.
 */

/** Price bump per share bought (internal pricing step). */
export const PRICE_STEP = 0.0001;

// ---------------------------------------------------------------------------
// Core normalization
// ---------------------------------------------------------------------------

/**
 * Normalize an array of raw weights so they sum to 1.
 *
 * - Clamps negatives/zeros to a tiny epsilon (no outcome ever shows 0%).
 * - Falls back to a uniform distribution if every value is zero.
 *
 * @example
 *   normalizeProbabilities([0.6, 0.6]) // → [0.5, 0.5]
 *   normalizeProbabilities([3, 1])     // → [0.75, 0.25]
 */
export function normalizeProbabilities(rawPrices: number[]): number[] {
  if (rawPrices.length === 0) return [];

  // Clamp negatives/zeros so no outcome vanishes from the display
  const clamped = rawPrices.map((p) => Math.max(p, 1e-6));
  const total = clamped.reduce((sum, p) => sum + p, 0);

  if (total <= 0) {
    // Pathological case — return uniform distribution
    const uniform = 1 / clamped.length;
    return clamped.map(() => uniform);
  }

  return clamped.map((p) => p / total);
}

/**
 * Derive normalized display probabilities from outcome objects with `current_price`.
 * The raw prices are used as relative weights; result always sums to 1.
 */
export function impliedOddsFromState(
  outcomes: { current_price: number }[],
): number[] {
  return normalizeProbabilities(outcomes.map((o) => o.current_price));
}

/**
 * Convert on-chain implied prices in basis points to normalized probabilities.
 * BPS values are used as relative weights (they need not sum to 10 000).
 */
export function normalizeOnchainBps(allBps: number[]): number[] {
  return normalizeProbabilities(allBps);
}

// ---------------------------------------------------------------------------
// Trade price update
// ---------------------------------------------------------------------------

/**
 * Compute new prices after a buy trade, then normalize so the result sums to 1.
 *
 * Pricing model (hackathon-simple):
 *   bumped_price = old_price + quantity × PRICE_STEP
 * After the bump, ALL outcomes are renormalized — so buying one outcome
 * simultaneously dilutes the implied probability of the others.
 *
 * @param rawPrices   Current raw price for every outcome (same order as DB rows)
 * @param tradedIndex Which outcome was bought (0-based index into rawPrices)
 * @param quantity    Shares bought
 * @returns           New normalized probabilities (length === rawPrices.length, sum === 1)
 */
export function updatePricesAfterTrade(
  rawPrices: number[],
  tradedIndex: number,
  quantity: number,
): number[] {
  if (rawPrices.length === 0) return [];

  const updated = rawPrices.map((p, i) =>
    i === tradedIndex ? p + quantity * PRICE_STEP : p,
  );

  return normalizeProbabilities(updated);
}

// ---------------------------------------------------------------------------
// Display formatting
// ---------------------------------------------------------------------------

/**
 * Format a single probability (0–1) as a whole-number percentage string.
 *
 * For a group of outcomes where the total must display as exactly 100%,
 * use `toRoundedPercentages()` instead.
 */
export function formatPercentage(probability: number): string {
  const clamped = Math.max(0, Math.min(1, probability));
  return `${Math.round(clamped * 100)}%`;
}

/**
 * Convert a set of normalized probabilities to integer percentages that
 * sum to exactly 100, using the largest-remainder method to distribute
 * the rounding error.
 *
 * @example
 *   toRoundedPercentages([1/3, 1/3, 1/3]) // → [34, 33, 33]  (sums to 100)
 *   toRoundedPercentages([0.5, 0.5])       // → [50, 50]
 */
export function toRoundedPercentages(probabilities: number[]): number[] {
  if (probabilities.length === 0) return [];

  const rawPcts = probabilities.map((p) =>
    Math.max(0, Math.min(1, p)) * 100,
  );
  const floors = rawPcts.map(Math.floor);
  const remainders = rawPcts.map((p, i) => p - floors[i]);

  const totalFloor = floors.reduce((s, v) => s + v, 0);
  let leftover = 100 - totalFloor; // always 0 ≤ leftover ≤ n

  // Distribute the leftover 1s to the outcomes with the biggest fractional parts
  const byRemainder = remainders
    .map((r, i) => ({ r, i }))
    .sort((a, b) => b.r - a.r);

  const result = [...floors];
  for (let k = 0; k < leftover; k++) {
    result[byRemainder[k].i]++;
  }

  return result;
}

/**
 * Format a set of normalized probabilities as percentage strings that
 * sum to exactly "100%" when their numeric parts are added.
 */
export function formatPercentages(probabilities: number[]): string[] {
  return toRoundedPercentages(probabilities).map((p) => `${p}%`);
}

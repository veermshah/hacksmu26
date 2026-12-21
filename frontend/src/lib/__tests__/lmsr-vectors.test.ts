/**
 * Golden vectors shared with the Rust program (docs/lmsr-vectors.json, written by the
 * program branch). Skips when the file is not present yet.
 *
 * Accepted shapes (the loader is tolerant until the format settles):
 *   { "cases" | "vectors": [ { "q": string[], "b": string, "outcome"?: number,
 *     "shares"?: string, "cost"?: string, "proceeds"?: string, "prices"?: string[],
 *     "max_loss"?: string } ] }
 * Numbers may be JSON numbers or decimal strings; `prices` are fixed point (1e12 = 1.0).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { maxLoss, pricesFp, quoteBuy, quoteSell } from "../lmsr";

const file = path.resolve(__dirname, "../../../../docs/lmsr-vectors.json");
const exists = fs.existsSync(file);

type Raw = string | number;
interface Vector {
  name?: string;
  q: Raw[];
  b: Raw;
  outcome?: number;
  shares?: Raw;
  cost?: Raw;
  proceeds?: Raw;
  prices?: Raw[];
  max_loss?: Raw;
  maxLoss?: Raw;
}

function load(): Vector[] {
  const json = JSON.parse(fs.readFileSync(file, "utf8"));
  const list = Array.isArray(json) ? json : (json.cases ?? json.vectors ?? []);
  return list as Vector[];
}

const big = (v: Raw) => BigInt(v);

describe.skipIf(!exists)("lmsr golden vectors", () => {
  const vectors = exists ? load() : [];

  it("has vectors", () => {
    expect(vectors.length).toBeGreaterThan(0);
  });

  vectors.forEach((v, idx) => {
    it(v.name ?? `vector ${idx}`, () => {
      const q = v.q.map(big);
      const b = big(v.b);
      if (v.cost !== undefined) {
        expect(quoteBuy(q, b, v.outcome ?? 0, big(v.shares ?? 0))).toBe(big(v.cost));
      }
      if (v.proceeds !== undefined) {
        expect(quoteSell(q, b, v.outcome ?? 0, big(v.shares ?? 0))).toBe(big(v.proceeds));
      }
      if (v.prices !== undefined) {
        expect(pricesFp(q, b)).toEqual(v.prices.map(big));
      }
      const ml = v.max_loss ?? v.maxLoss;
      if (ml !== undefined) {
        expect(maxLoss(b, q.length)).toBe(big(ml));
      }
    });
  });
});

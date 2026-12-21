import { describe, expect, it } from "vitest";
import { liveBoardMarkets, liveBoardPhase } from "../live-board";

const NOW = Date.parse("2026-12-21T12:00:00Z");
const FUTURE = "2026-12-22T00:00:00Z";
const PAST = "2026-12-21T11:00:00Z";

function m(slug: string, status: "open" | "closed" | "resolved", volume: number, closeTime = FUTURE) {
  return { slug, status, volume, closeTime };
}

describe("liveBoardPhase", () => {
  it("treats an open market past its close time as awaiting a result", () => {
    expect(liveBoardPhase(m("a", "open", 0), NOW)).toBe("open");
    expect(liveBoardPhase(m("a", "open", 0, PAST), NOW)).toBe("awaiting");
    expect(liveBoardPhase(m("a", "closed", 0), NOW)).toBe("awaiting");
    expect(liveBoardPhase(m("a", "resolved", 0, PAST), NOW)).toBe("resolved");
  });
});

describe("liveBoardMarkets", () => {
  it("lists open markets first, then awaiting a result, then resolved", () => {
    const markets = [
      m("resolved-big", "resolved", 900),
      m("open-small", "open", 10),
      m("closed", "closed", 500),
      m("open-big", "open", 300),
      m("past-close", "open", 50, PAST),
      m("resolved-small", "resolved", 5),
    ];
    expect(liveBoardMarkets(markets, { limit: 10, now: NOW }).map((x) => x.slug)).toEqual([
      "open-big",
      "open-small",
      "closed",
      "past-close",
      "resolved-big",
      "resolved-small",
    ]);
  });

  it("caps the board, dropping finished markets before open ones", () => {
    const markets = [m("r", "resolved", 999), m("c", "closed", 999), m("o1", "open", 1), m("o2", "open", 2)];
    expect(liveBoardMarkets(markets, { limit: 3, now: NOW }).map((x) => x.slug)).toEqual(["o2", "o1", "c"]);
  });

  it("does not mutate the input", () => {
    const markets = [m("b", "open", 1), m("a", "open", 2)];
    liveBoardMarkets(markets, { now: NOW });
    expect(markets.map((x) => x.slug)).toEqual(["b", "a"]);
  });
});

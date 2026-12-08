import { describe, expect, it } from "vitest";
import { DEFAULT_PERIOD, PERIOD_OPTIONS, parsePeriod, periodPhrase } from "./period";

describe("period", () => {
  it("reads a known cookie value and falls back to 28 days for anything else", () => {
    for (const o of PERIOD_OPTIONS) expect(parsePeriod(String(o.days))).toBe(o.days);
    for (const bad of [undefined, null, "", "14", "abc", "28; x"]) expect(parsePeriod(bad)).toBe(DEFAULT_PERIOD);
    expect(DEFAULT_PERIOD).toBe(28);
  });

  it("names the period in words", () => {
    expect(periodPhrase(7)).toBe("the last 7 days");
    expect(periodPhrase(90)).toBe("the last 3 months");
  });
});

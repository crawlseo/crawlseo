import { describe, expect, it } from "vitest";
import { breakdown, computeHidden, formatShare, periodDays, shareChange, type DayState } from "./hidden-queries-core";

const zero = { clicks: 0, impressions: 0 };

describe("computeHidden", () => {
  it("is total minus the query rows, with the share of clicks", () => {
    expect(computeHidden({ total: { clicks: 200, impressions: 5000 }, query: { clicks: 150, impressions: 4000 }, complete: true })).toEqual({
      available: true,
      totalClicks: 200,
      queryClicks: 150,
      hiddenClicks: 50,
      share: 0.25,
      clamped: false,
    });
  });

  it("gives no share, not 0% or NaN, when there were no clicks at all", () => {
    const f = computeHidden({ total: zero, query: zero, complete: true });
    expect(f).toMatchObject({ available: true, hiddenClicks: 0, share: null, clamped: false });
  });

  it("clamps hidden below zero (rounding or late data) to 0 and flags it", () => {
    const f = computeHidden({ total: { clicks: 10, impressions: 100 }, query: { clicks: 12, impressions: 90 }, complete: true });
    expect(f).toMatchObject({ available: true, hiddenClicks: 0, share: 0, clamped: true });
  });

  it("says not available for an incomplete period, whatever the numbers", () => {
    expect(computeHidden({ total: { clicks: 10, impressions: 100 }, query: zero, complete: false })).toEqual({
      available: false,
      reason: "incomplete",
    });
  });

  it("is 100% hidden for a site with clicks and no query rows at all", () => {
    expect(computeHidden({ total: { clicks: 7, impressions: 300 }, query: zero, complete: true })).toMatchObject({
      available: true,
      hiddenClicks: 7,
      share: 1,
    });
  });

  it("adds impressions only where both sides count them the same way", () => {
    const input = { total: { clicks: 10, impressions: 100 }, query: { clicks: 4, impressions: 120 }, complete: true };
    expect(computeHidden(input)).not.toHaveProperty("impressions");
    expect(computeHidden({ ...input, sameAggregation: true })).toMatchObject({
      impressions: { total: 100, hidden: 0, share: 0, clamped: true },
    });
  });
});

const day = (date: string, over: Partial<DayState> = {}): DayState => ({
  date,
  clicks: 10,
  impressions: 100,
  queryClicks: 6,
  queryImpressions: 80,
  pagesComplete: true,
  slicesComplete: true,
  ...over,
});
const range = { start: "2026-12-01", end: "2026-12-03" };

describe("periodDays", () => {
  it("adds up complete days", () => {
    const p = periodDays(range, [day("2026-12-01"), day("2026-12-02"), day("2026-12-03")]);
    expect(p).toMatchObject({ site: true, pages: true, slices: true, total: { clicks: 30, impressions: 300 }, query: { clicks: 18, impressions: 240 } });
  });

  it("is not available when one day's query rows are incomplete", () => {
    const p = periodDays(range, [day("2026-12-01"), day("2026-12-02", { queryClicks: null, queryImpressions: null }), day("2026-12-03")]);
    expect(p).toMatchObject({ site: false, pages: false, slices: false });
  });

  it("is not available when a day has no totals yet (missing, not zero)", () => {
    expect(periodDays(range, [day("2026-12-01"), day("2026-12-02")]).site).toBe(false);
  });

  it("keeps the site figure when only pages or slices are incomplete", () => {
    expect(periodDays(range, [day("2026-12-01"), day("2026-12-02", { pagesComplete: false }), day("2026-12-03")])).toMatchObject({
      site: true,
      pages: false,
      slices: true,
    });
    expect(periodDays(range, [day("2026-12-01"), day("2026-12-02", { slicesComplete: false }), day("2026-12-03")])).toMatchObject({
      site: true,
      pages: true,
      slices: false,
    });
  });

  it("counts a verified empty day as complete: nothing is hidden on it", () => {
    const empty = { clicks: 0, impressions: 0, queryClicks: null, queryImpressions: null, pagesComplete: false, slicesComplete: false };
    const p = periodDays(range, [day("2026-12-01"), day("2026-12-02", empty), day("2026-12-03")]);
    expect(p).toMatchObject({ site: true, pages: true, slices: true, active: ["2026-12-01", "2026-12-03"], total: { clicks: 20 } });
  });

  it("gives a zero site figure, not an error, for a period without any traffic", () => {
    const empty = { clicks: 0, impressions: 0, queryClicks: null, queryImpressions: null };
    const p = periodDays(range, ["2026-12-01", "2026-12-02", "2026-12-03"].map((d) => day(d, empty)));
    expect(computeHidden({ total: p.total, query: p.query, complete: p.site })).toMatchObject({ available: true, hiddenClicks: 0, share: null });
  });
});

describe("breakdown", () => {
  it("lists keys by total clicks, a key without query rows as 100% hidden", () => {
    const totals = new Map([
      ["usa", { clicks: 100, impressions: 1000 }],
      ["deu", { clicks: 5, impressions: 50 }],
      ["bra", { clicks: 0, impressions: 10 }],
    ]);
    const queries = new Map([["usa", { clicks: 80, impressions: 900 }]]);
    const rows = breakdown(totals, queries, true);
    expect(rows.map((r) => r.key)).toEqual(["usa", "deu"]);
    expect(rows[0].figure).toMatchObject({ hiddenClicks: 20, share: 0.2 });
    expect(rows[1].figure).toMatchObject({ hiddenClicks: 5, share: 1 });
  });

  it("is empty when the period is not complete", () => {
    expect(breakdown(new Map([["usa", { clicks: 1, impressions: 1 }]]), new Map(), false)).toEqual([]);
  });
});

describe("shareChange and formatShare", () => {
  it("gives the change in percentage points only when both shares exist", () => {
    const a = computeHidden({ total: { clicks: 100, impressions: 0 }, query: { clicks: 70, impressions: 0 }, complete: true });
    const b = computeHidden({ total: { clicks: 100, impressions: 0 }, query: { clicks: 80, impressions: 0 }, complete: true });
    expect(shareChange(a, b)).toBeCloseTo(10);
    expect(shareChange(a, computeHidden({ total: zero, query: zero, complete: true }))).toBeNull();
    expect(shareChange(a, computeHidden({ total: zero, query: zero, complete: false }))).toBeNull();
  });

  it("formats shares", () => {
    expect(formatShare(0.1234)).toBe("12.3%");
    expect(formatShare(1)).toBe("100%");
    expect(formatShare(0)).toBe("0%");
    expect(formatShare(null)).toBe("No clicks");
  });
});

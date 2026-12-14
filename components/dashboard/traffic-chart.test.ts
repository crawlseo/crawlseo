import { describe, expect, it } from "vitest";
import { fillDays } from "./traffic-chart";
import { gscRange } from "@/lib/google/gsc-date";

describe("traffic chart days", () => {
  // 18:00 on 13 Dec in Los Angeles, already 14 Dec in UTC.
  const now = new Date("2026-12-14T02:00:00Z");

  it("spans the period on the shared GSC calendar: verified zeros stay 0, missing days stay null", () => {
    const series = fillDays(
      [
        { date: "2026-12-04", clicks: 0, impressions: 0 },
        { date: "2026-12-10", clicks: 9, impressions: 90 },
      ],
      7,
      now
    );
    expect(series.map((d) => d.date)).toEqual(["2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"]);
    expect({ start: series[0].date, end: series.at(-1)!.date }).toEqual(gscRange(7, now));
    expect(series[0]).toEqual({ date: "2026-12-04", clicks: 0, impressions: 0 });
    expect(series[1].clicks).toBeNull();
    expect(series[6].clicks).toBe(9);
  });

  it("draws nothing before any data", () => {
    expect(fillDays([], 28, now)).toEqual([]);
  });
});

import { afterAll, describe, expect, it } from "vitest";
import {
  addDays,
  daysInRange,
  eachDay,
  gscDate,
  gscDayEnd,
  gscRange,
  isGscDay,
  lastCompleteGscDay,
  pacificToday,
  previousRange,
} from "./gsc-date";

const originalTZ = process.env.TZ;

afterAll(() => {
  process.env.TZ = originalTZ;
});

describe.each(["Europe/Madrid", "America/New_York", "UTC"])("gscDate under TZ=%s", (tz) => {
  it("returns UTC midnight of the GSC day", () => {
    process.env.TZ = tz;

    expect(gscDate("2026-09-14").toISOString()).toBe("2026-09-14T00:00:00.000Z");
    // Winter date too, so both sides of DST are covered.
    expect(gscDate("2026-01-05").toISOString()).toBe("2026-01-05T00:00:00.000Z");
  });

  it("differs from local midnight off UTC, so the TZ switch is really in effect", () => {
    process.env.TZ = tz;

    const localMidnight = new Date(2026, 8, 14).toISOString();
    if (tz === "UTC") {
      expect(localMidnight).toBe("2026-09-14T00:00:00.000Z");
    } else {
      // The old worker convention: 2026-09-13T22:00Z in Madrid, 04:00Z in New York.
      expect(localMidnight).not.toBe("2026-09-14T00:00:00.000Z");
    }
  });
});

describe("gscDate input validation", () => {
  it.each([
    "",
    "2026-9-14",
    "2026/09/14",
    "2026-09-14T00:00:00Z",
    " 2026-09-14",
    "2026-13-01",
    "2026-02-30",
    "2026-00-10",
    "not a date",
  ])("throws on %j", (input) => {
    expect(() => gscDate(input)).toThrow(/Invalid GSC date/);
  });

  it("accepts a leap day", () => {
    expect(gscDate("2028-02-29").toISOString()).toBe("2028-02-29T00:00:00.000Z");
  });
});

describe("the Pacific GSC calendar", () => {
  it.each([
    // Spring forward, Sunday 8 Mar 2026, 02:00 PST to 03:00 PDT.
    ["2026-03-08T07:59:00Z", "2026-03-07"], // 23:59 PST on the 7th
    ["2026-03-08T08:00:00Z", "2026-03-08"], // midnight PST
    ["2026-03-08T10:30:00Z", "2026-03-08"], // 03:30 PDT, right after the change
    ["2026-03-09T06:59:00Z", "2026-03-08"], // 23:59 PDT
    ["2026-03-09T07:00:00Z", "2026-03-09"], // midnight PDT: the day now starts at 07:00 UTC
    // Fall back, Sunday 1 Nov 2026, 02:00 PDT to 01:00 PST.
    ["2026-11-01T06:59:00Z", "2026-10-31"],
    ["2026-11-01T07:00:00Z", "2026-11-01"], // midnight PDT
    ["2026-11-01T09:30:00Z", "2026-11-01"], // 01:30 PST, the repeated hour
    ["2026-11-02T07:59:00Z", "2026-11-01"], // 23:59 PST
    ["2026-11-02T08:00:00Z", "2026-11-02"], // midnight PST: the day now starts at 08:00 UTC
  ])("at %s Pacific today is %s, whatever the server's time zone", (instant, day) => {
    for (const tz of ["UTC", "Europe/Madrid", "Asia/Tokyo"]) {
      process.env.TZ = tz;
      expect(pacificToday(new Date(instant))).toBe(day);
    }
  });

  it("ends default ranges on the last complete Google day and counts exactly N days across both changes", () => {
    const afterSpring = new Date("2026-03-20T20:00:00Z");
    expect(lastCompleteGscDay(afterSpring)).toBe("2026-03-17");
    expect(gscRange(28, afterSpring)).toEqual({ start: "2026-02-18", end: "2026-03-17" });
    expect(eachDay("2026-02-18", "2026-03-17")).toHaveLength(28);

    const afterFall = new Date("2026-11-10T20:00:00Z");
    const range = gscRange(28, afterFall);
    expect(range).toEqual({ start: "2026-10-11", end: "2026-11-07" });
    expect(daysInRange(range.start, range.end)).toBe(28);
    expect(previousRange(range)).toEqual({ start: "2026-09-13", end: "2026-10-10" });
    // Every label once: no day doubled or skipped by the repeated or the missing hour.
    expect(new Set(eachDay("2026-02-20", "2026-11-10")).size).toBe(daysInRange("2026-02-20", "2026-11-10"));
  });

  it("does day math on labels", () => {
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(daysInRange("2026-12-01", "2026-11-30")).toBe(0);
    expect(gscDayEnd("2026-09-14").toISOString()).toBe("2026-09-14T23:59:59.999Z");
    expect(isGscDay("2026-02-30")).toBe(false);
    expect(isGscDay("2026-02-28")).toBe(true);
  });
});

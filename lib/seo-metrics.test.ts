import type { PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// Period comparisons on the real Prisma client (PGlite), with rows stored the
// way the GSC sync stores them: one per date, none newer than the lag boundary.

const holder = vi.hoisted(() => ({ db: null as PrismaClient | null }));
vi.mock("@/lib/db", async () => {
  const { lazyDb } = await import("@/lib/testing/pglite");
  return { db: lazyDb(holder) };
});

import { createTestDb, type TestDb } from "@/lib/testing/pglite";
import { getDailyTraffic, getSitePeriodMetrics } from "./seo-metrics";
import { getContentDecay } from "./seo-opportunities";

const NOW = new Date("2026-03-20T12:00:00Z");
const NEWEST_GSC_DATE = Date.parse("2026-03-17T00:00:00Z");
const DAY = 86_400_000;

let t: TestDb;
let db: PrismaClient;

beforeAll(async () => {
  t = await createTestDb();
  db = holder.db = t.db;
  const user = await db.user.create({ data: { email: "owner@example.com" } });
  await db.site.create({ data: { id: "flat", userId: user.id, domain: "example.com" } });
  await db.page.createMany({
    data: Array.from({ length: 70 }, (_, i) => ({
      siteId: "flat",
      url: "https://example.com/a",
      date: new Date(NEWEST_GSC_DATE - i * DAY),
      clicks: 10,
      impressions: 100,
      ctr: 0.1,
      position: 5,
    })),
  });
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
}, 120_000);

afterEach(() => {
  vi.setSystemTime(NOW);
});

afterAll(async () => {
  vi.useRealTimers();
  await t?.close();
});

describe("period comparisons", () => {
  it.each([7, 28])("shows no change on flat traffic over %i days", async (days) => {
    const { current, previous, deltas } = await getSitePeriodMetrics("flat", days);
    expect(current.clicks).toBe(10 * days);
    expect(previous.clicks).toBe(10 * days);
    expect(deltas.clicks).toBe(0);
    expect(deltas.impressions).toBe(0);
  });

  it("still shows traffic that really stopped", async () => {
    vi.setSystemTime(new Date(NOW.getTime() + 7 * DAY));
    const { current, previous, deltas } = await getSitePeriodMetrics("flat", 7);
    expect(current.clicks).toBe(0);
    expect(previous.clicks).toBe(70);
    expect(deltas.clicks).toBe(-100);
  });

  it("reads existing Page rows until the first new sync fills the totals, marked partial", async () => {
    const m = await getSitePeriodMetrics("flat", 28);
    expect(m.source).toBe("pages");
    expect(m.partial).toBe(true);
    // The Page rows cover every day of the period before, so the old comparison stands.
    expect(m.comparison).toBe("delta");
    expect(m.coverage.previous).toMatchObject({ days: 28, coveredDays: 28, complete: true });
  });

  it("does not report flat traffic as content decay", async () => {
    expect(await getContentDecay("flat")).toEqual([]);
  });
});

const day = (offset: number) => new Date(NEWEST_GSC_DATE - offset * DAY);

describe("comparable periods", () => {
  it("shows no delta when the period before has no data yet (old Page rows, first sync)", async () => {
    const user = await db.user.create({ data: { email: "first@example.com" } });
    await db.site.create({ data: { id: "first", userId: user.id, domain: "first.example" } });
    await db.page.createMany({
      data: Array.from({ length: 28 }, (_, i) => ({ siteId: "first", url: "https://first.example/", date: day(i), clicks: 5, impressions: 50, position: 3 })),
    });
    const m = await getSitePeriodMetrics("first", 28);
    expect(m.comparison).toBe("no-previous");
    expect(m.current.clicks).toBe(140);
    // Not +100% and not "-3 places": no change is claimed at all.
    expect(m.deltas).toEqual({ clicks: 0, impressions: 0, avgPosition: 0, avgCtr: 0 });
  });

  it("reads totals from the totals table once it has rows, and needs the period before fully covered", async () => {
    const user = await db.user.create({ data: { email: "totals@example.com" } });
    await db.site.create({ data: { id: "totals", userId: user.id, domain: "totals.example" } });
    // The Page rows undercount (a capped request); the totals table has Google's property totals.
    await db.page.createMany({
      data: Array.from({ length: 56 }, (_, i) => ({ siteId: "totals", url: "https://totals.example/", date: day(i), clicks: 1, impressions: 10, position: 9 })),
    });
    const totals = (from: number, to: number) =>
      Array.from({ length: to - from }, (_, k) => ({
        siteId: "totals",
        property: "sc-domain:totals.example",
        date: day(from + k),
        clicks: 20,
        impressions: 400,
        ctr: 0.05,
        position: 4,
      }));
    await db.gscDailyTotal.createMany({ data: totals(0, 28) });

    let m = await getSitePeriodMetrics("totals", 28);
    expect(m.source).toBe("totals");
    expect(m.partial).toBe(false);
    expect(m.current).toMatchObject({ clicks: 560, impressions: 11_200, avgPosition: 4 });
    expect(m.comparison).toBe("no-previous");
    expect(m.coverage.previous).toMatchObject({ coveredDays: 0, missingDays: 28, complete: false });
    expect(m.deltas.clicks).toBe(0);

    // One day short of a full period before: still no comparison.
    await db.gscDailyTotal.createMany({ data: totals(28, 55) });
    m = await getSitePeriodMetrics("totals", 28);
    expect(m.comparison).toBe("no-previous");

    await db.gscDailyTotal.createMany({ data: totals(55, 56) });
    m = await getSitePeriodMetrics("totals", 28);
    expect(m.comparison).toBe("delta");
    expect(m.deltas).toEqual({ clicks: 0, impressions: 0, avgPosition: 0, avgCtr: 0 });

    // The chart reads the same table.
    const traffic = await getDailyTraffic("totals", 7);
    expect(traffic).toHaveLength(7);
    expect(traffic.every((d) => d.clicks === 20)).toBe(true);
  });
});

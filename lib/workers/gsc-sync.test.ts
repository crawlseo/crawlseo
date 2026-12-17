import type { PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The Search Console sync on the real Prisma client (PGlite) with Google
// faked at the HTTP boundary: totals, per-day detail with pagination and the
// daily cap, partial failures, the import record, and the cards' totals.

const holder = vi.hoisted(() => ({ db: null as PrismaClient | null }));
vi.mock("@/lib/db", async () => {
  const { lazyDb } = await import("@/lib/testing/pglite");
  return { db: lazyDb(holder) };
});
vi.mock("@/lib/google/google-auth", () => ({
  getAccessToken: vi.fn(async () => "test-token"),
  ReauthRequiredError: class ReauthRequiredError extends Error {},
}));

import { createTestDb, type TestDb } from "@/lib/testing/pglite";
import { addDays, eachDay } from "@/lib/google/gsc-date";
import { getDailyTraffic, getSitePeriodMetrics } from "@/lib/seo-metrics";
import { getPagesHidden, getSiteHidden } from "@/lib/hidden-queries";
import { BACKFILL_DETAIL_DAYS, DETAIL_DAYS, runGSCSync, TOTALS_DAYS, type SyncOptions } from "./gsc-sync";

// 12:00 in Los Angeles on 14 Dec: Pacific today is 14 Dec, the last complete Google day 11 Dec.
const NOW = new Date("2026-12-14T20:00:00Z");
const LAST_COMPLETE = "2026-12-11";
const TOTALS_START = addDays("2026-12-13", -(TOTALS_DAYS - 1));

let t: TestDb;
let db: PrismaClient;
let userId: string;

beforeAll(async () => {
  t = await createTestDb();
  db = holder.db = t.db;
  userId = (await db.user.create({ data: { email: "owner@example.com" } })).id;
}, 60_000);

afterAll(async () => {
  await t?.close();
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

let n = 0;
async function newSite(gscProperty = "sc-domain:a.example") {
  const site = await db.site.create({ data: { userId, domain: `s${++n}.example`, gscProperty } });
  return { id: site.id, gscProperty };
}

type Totals = { clicks: number; impressions: number; position?: number };
type PageRow = { page: string; clicks: number; impressions: number; position?: number };
type KwRow = { query: string; clicks: number; impressions: number };
type SliceRow = { key: string; clicks: number; impressions: number };
type Req = { kind: "totals" | "page" | "query" | "device" | "country"; day: string; startRow: number };

/** A fake Google: totals, page and keyword rows per day, paged like the API. */
function fakeGoogle(spec: {
  totals: (day: string) => Totals | null;
  pages?: (day: string) => PageRow[];
  keywords?: (day: string) => KwRow[];
  /** Device-only and country-only rows; by default all of the day's totals on MOBILE and usa. */
  devices?: (day: string) => SliceRow[];
  countries?: (day: string) => SliceRow[];
  firstIncompleteDate?: string | null;
  fail?: (req: Req) => number | null;
}) {
  const calls: Req[] = [];
  const cache = new Map<string, unknown[]>();
  const fetchImpl = async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { startDate: string; endDate: string; dimensions: string[]; rowLimit: number; startRow: number };
    const kind: Req["kind"] = body.dimensions[0] === "date" ? "totals" : (body.dimensions[0] as Exclude<Req["kind"], "totals">);
    const req: Req = { kind, day: body.startDate, startRow: body.startRow };
    calls.push(req);
    const status = spec.fail?.(req);
    if (status) return new Response("failure", { status, statusText: status === 429 ? "Too Many Requests" : "Internal Server Error" });

    let rows: unknown[];
    if (kind === "totals") {
      rows = eachDay(body.startDate, body.endDate).flatMap((d) => {
        const v = spec.totals(d);
        return v ? [{ keys: [d], clicks: v.clicks, impressions: v.impressions, ctr: v.impressions ? v.clicks / v.impressions : 0, position: v.position ?? 5 }] : [];
      });
      const fid = spec.firstIncompleteDate === undefined ? "2026-12-12" : spec.firstIncompleteDate;
      const page = rows.slice(body.startRow, body.startRow + body.rowLimit);
      return Response.json({ ...(page.length && { rows: page }), ...(fid && { metadata: { firstIncompleteDate: fid } }) });
    }
    if (kind === "device" || kind === "country") {
      const fallback = (key: string) => (d: string) => {
        const v = spec.totals(d);
        return v && v.impressions > 0 ? [{ key, clicks: v.clicks, impressions: v.impressions }] : [];
      };
      const of = kind === "device" ? (spec.devices ?? fallback("MOBILE")) : (spec.countries ?? fallback("usa"));
      rows = eachDay(body.startDate, body.endDate).flatMap((d) =>
        of(d).map((r) => ({ keys: [r.key, d], clicks: r.clicks, impressions: r.impressions, ctr: 0, position: 3 }))
      );
      const page = rows.slice(body.startRow, body.startRow + body.rowLimit);
      return Response.json(page.length ? { rows: page } : {});
    }
    const key = `${kind}:${body.startDate}`;
    if (!cache.has(key)) {
      cache.set(
        key,
        kind === "page"
          ? (spec.pages?.(body.startDate) ?? []).map((r) => ({ keys: [r.page, body.startDate], clicks: r.clicks, impressions: r.impressions, ctr: r.impressions ? r.clicks / r.impressions : 0, position: r.position ?? 5 }))
          : (spec.keywords?.(body.startDate) ?? []).map((r) => ({ keys: [r.query, "https://a.example/", body.startDate, "MOBILE", "usa"], clicks: r.clicks, impressions: r.impressions, ctr: r.impressions ? r.clicks / r.impressions : 0, position: 4 }))
      );
    }
    // Google never serves more than 50,000 rows of one day.
    const all = cache.get(key)!.slice(0, 50_000);
    const page = all.slice(body.startRow, body.startRow + body.rowLimit);
    return Response.json(page.length ? { rows: page } : {});
  };
  return { fetchImpl: fetchImpl as typeof fetch, calls };
}

const steady = (day: string): Totals | null => (day >= TOTALS_START ? { clicks: 10, impressions: 100 } : null);
const twoPages = () => [
  { page: "https://a.example/", clicks: 6, impressions: 60 },
  { page: "https://a.example/b", clicks: 4, impressions: 40 },
];
const oneKeyword = () => [{ query: "a example", clicks: 3, impressions: 30 }];

function sync(site: { id: string; gscProperty: string }, google: ReturnType<typeof fakeGoogle>, opts: SyncOptions = {}) {
  return runGSCSync(userId, site.id, site.gscProperty, { db, fetchImpl: google.fetchImpl, ...opts });
}

const pagesOn = (siteId: string, day: string) =>
  db.page.findMany({ where: { siteId, date: new Date(`${day}T00:00:00.000Z`) }, orderBy: { url: "asc" } });

describe("first sync", () => {
  it("stores final totals for every day, backfills detail for two 28-day periods and records the import", async () => {
    const site = await newSite();
    const google = fakeGoogle({ totals: steady, pages: twoPages, keywords: oneKeyword });
    const result = await sync(site, google);

    expect(result).toMatchObject({
      success: true,
      status: "complete",
      backfill: true,
      totalsStartDate: TOTALS_START,
      totalsEndDate: LAST_COMPLETE, // the day before firstIncompleteDate
      startDate: addDays(LAST_COMPLETE, -(BACKFILL_DETAIL_DAYS - 1)),
      endDate: LAST_COMPLETE,
      daysTotal: BACKFILL_DETAIL_DAYS,
      daysImported: BACKFILL_DETAIL_DAYS,
      daysTruncated: 0,
      daysFailed: 0,
      pagesInserted: 2 * BACKFILL_DETAIL_DAYS,
      keywordsInserted: BACKFILL_DETAIL_DAYS,
    });
    expect(await db.gscDailyTotal.count({ where: { siteId: site.id } })).toBe(TOTALS_DAYS - 2);
    // Days Google has not finalised are not stored: they are missing, not zero.
    expect(await db.gscDailyTotal.count({ where: { siteId: site.id, date: { gt: new Date(`${LAST_COMPLETE}T00:00:00Z`) } } })).toBe(0);
    // One totals request; one page and one keyword request per detail day.
    expect(google.calls.filter((c) => c.kind === "totals")).toHaveLength(1);
    expect(google.calls.filter((c) => c.kind === "page")).toHaveLength(BACKFILL_DETAIL_DAYS);

    const record = await db.gscImport.findUniqueOrThrow({ where: { id: result.importId } });
    expect(record).toMatchObject({
      siteId: site.id,
      property: site.gscProperty,
      status: "complete",
      backfill: true,
      daysFetched: TOTALS_DAYS - 2,
      daysWritten: BACKFILL_DETAIL_DAYS,
      daysTruncated: 0,
      rowsRejected: 0,
    });
    expect(record.finishedAt).not.toBeNull();

    // The next run is a regular one: 28 days of detail.
    const again = await sync(site, fakeGoogle({ totals: steady, pages: twoPages, keywords: oneKeyword }));
    expect(again).toMatchObject({ backfill: false, daysTotal: DETAIL_DAYS, status: "complete" });
  });

  it("shows no delta and no +100% on the cards after a first sync on steady traffic", async () => {
    const site = await newSite();
    await sync(site, fakeGoogle({ totals: steady, pages: twoPages, keywords: oneKeyword }));
    for (const days of [7, 28, 90]) {
      const m = await getSitePeriodMetrics(site.id, days);
      expect(m.source).toBe("totals");
      expect(m.comparison).toBe("delta");
      expect(m.current.clicks).toBe(10 * days);
      expect(m.previous.clicks).toBe(10 * days);
      expect(m.deltas).toEqual({ clicks: 0, impressions: 0, avgPosition: 0, avgCtr: 0 });
      expect(m.coverage.current).toMatchObject({ days, coveredDays: days, complete: true, endDate: LAST_COMPLETE });
    }
  });

  it("says New traffic, not +100%, when the period before is a verified zero", async () => {
    const site = await newSite();
    const recent = (day: string) => (day > addDays(LAST_COMPLETE, -10) ? { clicks: 5, impressions: 50 } : null);
    const result = await sync(site, fakeGoogle({ totals: recent, pages: twoPages, keywords: oneKeyword }));
    expect(result.daysEmpty).toBe(TOTALS_DAYS - 2 - 10);

    const m = await getSitePeriodMetrics(site.id, 28);
    expect(m.comparison).toBe("new-traffic");
    expect(m.previous.clicks).toBe(0);
    expect(m.coverage.previous.emptyDays).toBe(28);
    expect(m.deltas.clicks).toBe(0);
    // Empty days are verified zeros, so the chart gets 0 for them, not a gap.
    const traffic = await getDailyTraffic(site.id, 28);
    expect(traffic).toHaveLength(28);
    expect(traffic[0]).toMatchObject({ clicks: 0, impressions: 0 });
  });

  it.each(["Europe/Madrid", "America/New_York"])("stores every day at UTC midnight under TZ=%s", async (tz) => {
    const before = process.env.TZ;
    process.env.TZ = tz;
    try {
      const site = await newSite();
      await sync(site, fakeGoogle({ totals: steady, pages: twoPages, keywords: oneKeyword }));
      const midnight = new Date(`${LAST_COMPLETE}T00:00:00.000Z`);
      expect(await db.gscDailyTotal.count({ where: { siteId: site.id, date: midnight } })).toBe(1);
      expect(await db.page.count({ where: { siteId: site.id, date: midnight } })).toBe(2);
      expect(await db.keyword.count({ where: { siteId: site.id, date: midnight } })).toBe(1);
    } finally {
      process.env.TZ = before;
    }
  });

  it("without firstIncompleteDate, ends at the newest row or the last complete Google day", async () => {
    const site = await newSite();
    const result = await sync(site, fakeGoogle({ totals: (d) => (d <= "2026-12-01" ? { clicks: 1, impressions: 2 } : null), firstIncompleteDate: null }));
    expect(result.totalsEndDate).toBe(LAST_COMPLETE);
  });
});

describe("totals on the cards", () => {
  it("equal the totals table, not the sum of a truncated day's pages", async () => {
    const site = await newSite();
    const BIG_DAY = "2026-12-05";
    const many = Array.from({ length: 60_000 }, (_, i) => ({ page: `https://a.example/p${i}`, clicks: 0, impressions: 1 }));
    const google = fakeGoogle({
      totals: (d) => (d === BIG_DAY ? { clicks: 900, impressions: 120_000 } : steady(d)),
      pages: (d) => (d === BIG_DAY ? many : twoPages()),
      keywords: oneKeyword,
    });
    const result = await sync(site, google);
    expect(result.status).toBe("complete");
    expect(result.daysTruncated).toBe(1);

    const big = await db.gscDailyTotal.findFirstOrThrow({ where: { siteId: site.id, date: new Date(`${BIG_DAY}T00:00:00Z`) } });
    expect(big).toMatchObject({ pagesTruncated: true, keywordsTruncated: false, clicks: 900, impressions: 120_000 });
    expect(await db.page.count({ where: { siteId: site.id, date: big.date } })).toBe(50_000);

    const totals = await db.gscDailyTotal.aggregate({
      where: { siteId: site.id, date: { gte: new Date(`${addDays(LAST_COMPLETE, -27)}T00:00:00Z`) } },
      _sum: { clicks: true, impressions: true },
    });
    const m = await getSitePeriodMetrics(site.id, 28);
    expect(m.current.clicks).toBe(totals._sum.clicks);
    expect(m.current.impressions).toBe(totals._sum.impressions);
    expect(m.current.impressions).toBe(27 * 100 + 120_000);
    // The pages of that day add up to 50,000 impressions: what the old cards would have shown.
    expect(m.coverage.current.truncatedDays).toBe(1);
  }, 120_000);
});

describe("refreshing days", () => {
  it("replaces a day that shrinks on refresh, pages and keywords", async () => {
    const site = await newSite();
    await sync(site, fakeGoogle({ totals: steady, pages: twoPages, keywords: () => [...oneKeyword(), { query: "gone", clicks: 1, impressions: 9 }] }));
    expect(await pagesOn(site.id, LAST_COMPLETE)).toHaveLength(2);

    await sync(site, fakeGoogle({ totals: steady, pages: () => [{ page: "https://a.example/", clicks: 7, impressions: 70 }], keywords: oneKeyword }));
    const rows = await pagesOn(site.id, LAST_COMPLETE);
    expect(rows.map((r) => [r.url, r.clicks])).toEqual([["https://a.example/", 7]]);
    const keywords = await db.keyword.findMany({ where: { siteId: site.id, date: new Date(`${LAST_COMPLETE}T00:00:00Z`) } });
    expect(keywords.map((k) => k.query)).toEqual(["a example"]);
  });

  it("keeps a day's old detail when its second page fails, and ends partial with the reason", async () => {
    const site = await newSite();
    await sync(site, fakeGoogle({ totals: steady, pages: twoPages, keywords: oneKeyword }));

    const FAIL_DAY = "2026-12-03";
    const many = Array.from({ length: 30_000 }, (_, i) => ({ page: `https://a.example/q${i}`, clicks: 0, impressions: 1 }));
    const result = await sync(
      site,
      fakeGoogle({
        totals: steady,
        pages: (d) => (d === FAIL_DAY ? many : twoPages()),
        keywords: oneKeyword,
        fail: (r) => (r.kind === "page" && r.day === FAIL_DAY && r.startRow === 25_000 ? 500 : null),
      })
    );

    expect(result).toMatchObject({ success: true, status: "partial", daysTotal: DETAIL_DAYS, daysImported: DETAIL_DAYS - 1, daysFailed: 1 });
    expect(result.failureReason).toMatch(/500/);
    expect((await pagesOn(site.id, FAIL_DAY)).map((r) => r.url)).toEqual(["https://a.example/", "https://a.example/b"]);
    const record = await db.gscImport.findUniqueOrThrow({ where: { id: result.importId } });
    expect(record).toMatchObject({ status: "partial", daysFailed: 1 });
    expect(record.error).toMatch(/500/);
  });

  it("counts a rejected DB batch, keeps that day's old rows and saves the other days", async () => {
    const site = await newSite();
    await sync(site, fakeGoogle({ totals: steady, pages: twoPages, keywords: oneKeyword }));

    const real = db.$transaction.bind(db);
    let calls = 0;
    // Call 1 writes the totals, call 2 the device and country totals; call 3 is the first day's page batch (the newest day): reject it.
    vi.spyOn(db, "$transaction").mockImplementation(((arg: unknown) => {
      calls++;
      if (calls === 3) return Promise.reject(new Error("connection reset while writing"));
      return real(arg as never);
    }) as never);

    const result = await sync(
      site,
      fakeGoogle({ totals: steady, pages: () => [{ page: "https://a.example/new", clicks: 10, impressions: 100 }], keywords: oneKeyword })
    );

    expect(result).toMatchObject({ status: "partial", daysFailed: 1, daysImported: DETAIL_DAYS - 1, rowsRejected: 1 });
    expect(result.failureReason).toBe("connection reset while writing");
    // The rejected day still has its earlier rows; the day before it was replaced.
    expect((await pagesOn(site.id, LAST_COMPLETE)).map((r) => r.url)).toEqual(["https://a.example/", "https://a.example/b"]);
    expect((await pagesOn(site.id, addDays(LAST_COMPLETE, -1))).map((r) => r.url)).toEqual(["https://a.example/new"]);
  });

  it("fails the import and the job when the totals cannot be fetched, and writes nothing", async () => {
    const site = await newSite();
    const google = fakeGoogle({ totals: steady, fail: (r) => (r.kind === "totals" ? 429 : null) });
    await expect(sync(site, google)).rejects.toThrow(/quota exhausted/);
    expect(await db.gscDailyTotal.count({ where: { siteId: site.id } })).toBe(0);
    const record = await db.gscImport.findFirstOrThrow({ where: { siteId: site.id } });
    expect(record.status).toBe("failed");
    expect(record.error).toMatch(/429/);
    // A failed import is not a finished backfill: the next run backfills again.
    const next = await sync(site, fakeGoogle({ totals: steady, pages: twoPages, keywords: oneKeyword }));
    expect(next.backfill).toBe(true);
  });

  it("stops starting days near the job deadline and says so", async () => {
    const site = await newSite();
    const result = await sync(site, fakeGoogle({ totals: steady, pages: twoPages, keywords: oneKeyword }), { deadline: Date.now() });
    expect(result).toMatchObject({ status: "partial", daysImported: 0, daysFailed: BACKFILL_DETAIL_DAYS });
    expect(result.failureReason).toMatch(/ran out of time/);
    // The totals are in all the same.
    expect(result.daysWithTotals).toBe(TOTALS_DAYS - 2);
  });

  it("drops the totals of a property the site no longer points at", async () => {
    const site = await newSite("sc-domain:old.example");
    await sync(site, fakeGoogle({ totals: steady }));
    const moved = { id: site.id, gscProperty: "sc-domain:new.example" };
    await db.site.update({ where: { id: site.id }, data: { gscProperty: moved.gscProperty } });
    const result = await sync(moved, fakeGoogle({ totals: (d) => (d === LAST_COMPLETE ? { clicks: 1, impressions: 1 } : null) }));
    expect(result.backfill).toBe(true);
    const props = await db.gscDailyTotal.groupBy({ by: ["property"], where: { siteId: site.id } });
    expect(props.map((p) => p.property)).toEqual(["sc-domain:new.example"]);
  });
});

describe("hidden queries", () => {
  const last = (days: number, end = LAST_COMPLETE) => ({ start: addDays(end, -(days - 1)), end });
  const dayOf = (siteId: string, day: string) =>
    db.gscDailyTotal.findFirstOrThrow({ where: { siteId, date: new Date(`${day}T00:00:00Z`) } });

  it("gives exact hidden clicks for the site, pages, devices and countries", async () => {
    const site = await newSite();
    const google = fakeGoogle({ totals: steady, pages: twoPages, keywords: oneKeyword });
    const result = await sync(site, google);
    expect(result).toMatchObject({ status: "complete", queryDaysIncomplete: 0, slicesComplete: true });
    // Two extra requests a run: device-only and country-only rows for the whole detail range.
    expect(google.calls.filter((c) => c.kind === "device")).toHaveLength(1);
    expect(google.calls.filter((c) => c.kind === "country")).toHaveLength(1);
    expect(await db.gscImport.findUniqueOrThrow({ where: { id: result.importId } })).toMatchObject({
      queryComplete: true,
      queryDaysIncomplete: 0,
      slicesComplete: true,
    });
    expect(await dayOf(site.id, LAST_COMPLETE)).toMatchObject({ clicks: 10, queryClicks: 3, queryImpressions: 30, pagesComplete: true, slicesComplete: true });

    // 10 clicks a day in the totals, 3 in the one visible query.
    const h = await getSiteHidden(site.id, last(28));
    expect(h.site).toMatchObject({ available: true, totalClicks: 280, queryClicks: 84, hiddenClicks: 196, share: 0.7, clamped: false });
    expect(h.site).not.toHaveProperty("impressions");
    expect(h.change).toBeCloseTo(0);
    expect(h.breakdownAvailable).toBe(true);
    expect(h.devices).toEqual([{ key: "MOBILE", figure: expect.objectContaining({ hiddenClicks: 196, share: 0.7 }) }]);
    expect(h.countries).toEqual([{ key: "usa", figure: expect.objectContaining({ hiddenClicks: 196, share: 0.7 }) }]);

    // Pages: page rows against the page's query rows, impressions included.
    const pages = await getPagesHidden(site.id, last(28));
    expect(pages.available).toBe(true);
    expect(pages.byUrl.get("https://a.example/")).toMatchObject({
      hiddenClicks: 28 * 3,
      share: 0.5,
      impressions: { total: 28 * 60, hidden: 28 * 30, share: 0.5, clamped: false },
    });
    // No visible query lands on /b: all of its clicks come from hidden queries.
    expect(pages.byUrl.get("https://a.example/b")).toMatchObject({ hiddenClicks: 28 * 4, share: 1 });
  });

  it("is 100% hidden on a small site whose every query is anonymised", async () => {
    const site = await newSite();
    await sync(site, fakeGoogle({ totals: steady, pages: twoPages, keywords: () => [] }));
    const h = await getSiteHidden(site.id, last(7));
    expect(h.site).toMatchObject({ available: true, hiddenClicks: 70, share: 1 });
  });

  it("pages through every query row (startRow until a short page) before counting anything hidden", async () => {
    const site = await newSite();
    const BIG_DAY = addDays(LAST_COMPLETE, -3);
    // 30,000 query rows: two requests of up to 25,000.
    const many = Array.from({ length: 30_000 }, (_, i) => ({ query: `q${i}`, clicks: 1, impressions: 2 }));
    const google = fakeGoogle({
      totals: (d) => (d === BIG_DAY ? { clicks: 30_500, impressions: 70_000 } : steady(d)),
      pages: twoPages,
      keywords: (d) => (d === BIG_DAY ? many : oneKeyword()),
    });
    const result = await sync(site, google);
    expect(result).toMatchObject({ status: "complete", queryDaysIncomplete: 0 });
    expect(google.calls.filter((c) => c.kind === "query" && c.day === BIG_DAY).map((c) => c.startRow)).toEqual([0, 25_000]);
    // Every one of the 30,000 rows is counted: only 500 clicks are hidden, not 5,500.
    expect(await dayOf(site.id, BIG_DAY)).toMatchObject({ queryClicks: 30_000 });
    const h = await getSiteHidden(site.id, last(7));
    expect(h.site).toMatchObject({ available: true, totalClicks: 6 * 10 + 30_500, hiddenClicks: 6 * 7 + 500 });
  }, 120_000);

  it("records a day that hits Google's daily row cap as incomplete: Not available, never a bigger hidden share", async () => {
    const site = await newSite();
    const CAPPED = addDays(LAST_COMPLETE, -10);
    const many = Array.from({ length: 60_000 }, (_, i) => ({ query: `q${i}`, clicks: 0, impressions: 1 }));
    const result = await sync(
      site,
      fakeGoogle({ totals: steady, pages: twoPages, keywords: (d) => (d === CAPPED ? many : oneKeyword()) })
    );
    expect(result).toMatchObject({ daysTruncated: 1, queryDaysIncomplete: 1 });
    expect(await db.gscImport.findUniqueOrThrow({ where: { id: result.importId } })).toMatchObject({
      queryComplete: false,
      queryDaysIncomplete: 1,
    });
    expect(await dayOf(site.id, CAPPED)).toMatchObject({ keywordsTruncated: true, queryClicks: null, queryImpressions: null });
    expect(await db.gscQuerySlice.count({ where: { siteId: site.id, date: new Date(`${CAPPED}T00:00:00Z`) } })).toBe(0);

    // A period with the capped day: not available, for the site, its pages and the breakdown.
    const month = await getSiteHidden(site.id, last(28));
    expect(month.site).toEqual({ available: false, reason: "incomplete" });
    expect(month.change).toBeNull();
    expect(month.breakdownAvailable).toBe(false);
    expect(month.devices).toEqual([]);
    expect((await getPagesHidden(site.id, last(28))).available).toBe(false);
    // A week after it is complete.
    expect((await getSiteHidden(site.id, last(7))).site).toMatchObject({ available: true, hiddenClicks: 49 });
  }, 120_000);

  it("leaves a day without query sums when a query request fails on its first sync", async () => {
    const site = await newSite();
    const FAIL_DAY = addDays(LAST_COMPLETE, -2);
    const result = await sync(
      site,
      fakeGoogle({ totals: steady, pages: twoPages, keywords: oneKeyword, fail: (r) => (r.kind === "query" && r.day === FAIL_DAY ? 500 : null) })
    );
    expect(result).toMatchObject({ status: "partial", queryDaysIncomplete: 1 });
    expect(await dayOf(site.id, FAIL_DAY)).toMatchObject({ queryClicks: null });
    expect((await getSiteHidden(site.id, last(7))).site.available).toBe(false);
  });

  it("treats a rejected query row as incomplete: its clicks would look hidden", async () => {
    const site = await newSite();
    await sync(site, fakeGoogle({ totals: steady, pages: twoPages, keywords: oneKeyword }));
    const BAD_DAY = addDays(LAST_COMPLETE, -1);
    const result = await sync(
      site,
      fakeGoogle({
        totals: steady,
        pages: twoPages,
        keywords: (d) => (d === BAD_DAY ? [...oneKeyword(), { query: "broken", clicks: 1.5, impressions: 3 }] : oneKeyword()),
      })
    );
    expect(result.queryDaysIncomplete).toBe(1);
    expect(await dayOf(site.id, BAD_DAY)).toMatchObject({ queryClicks: null });
    expect((await getSiteHidden(site.id, last(7))).site.available).toBe(false);
  });

  it("keeps the site figure but no breakdown when the device or country request fails", async () => {
    const site = await newSite();
    const result = await sync(
      site,
      fakeGoogle({ totals: steady, pages: twoPages, keywords: oneKeyword, fail: (r) => (r.kind === "country" ? 500 : null) })
    );
    expect(result).toMatchObject({ status: "partial", slicesComplete: false, queryDaysIncomplete: 0 });
    expect(result.failureReason).toMatch(/device and country totals/);
    expect(await db.gscDimensionTotal.count({ where: { siteId: site.id } })).toBe(0);
    const h = await getSiteHidden(site.id, last(28));
    expect(h.site.available).toBe(true);
    expect(h.breakdownAvailable).toBe(false);
  });

  it("backfills the detail range on the first sync after the upgrade, so the period before is available", async () => {
    const site = await newSite();
    await sync(site, fakeGoogle({ totals: steady, pages: twoPages, keywords: oneKeyword }));
    // As stored before the upgrade: no query sums, imports without query completeness.
    await db.gscImport.updateMany({ where: { siteId: site.id }, data: { queryComplete: null } });
    await db.gscDailyTotal.updateMany({ where: { siteId: site.id }, data: { queryClicks: null, queryImpressions: null } });
    expect((await getSiteHidden(site.id, last(28))).site.available).toBe(false);

    const result = await sync(site, fakeGoogle({ totals: steady, pages: twoPages, keywords: oneKeyword }));
    expect(result).toMatchObject({ backfill: false, daysTotal: BACKFILL_DETAIL_DAYS });
    const h = await getSiteHidden(site.id, last(28));
    expect(h.site.available).toBe(true);
    expect(h.previous.available).toBe(true);
    expect(h.change).toBeCloseTo(0);
  });
});

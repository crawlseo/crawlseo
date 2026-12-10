import type { PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The generative AI sync on the real Prisma client (PGlite): backfill from
// 18 May 2026, the 28-day refresh after it, idempotent upserts, a property
// change, and the reads the Pages page and the overview card use.

const holder = vi.hoisted(() => ({ db: null as PrismaClient | null }));
vi.mock("@/lib/db", async () => {
  const { lazyDb } = await import("@/lib/testing/pglite");
  return { db: lazyDb(holder) };
});

import { createTestDb, type TestDb } from "@/lib/testing/pglite";
import { GscApiError, type AiRow } from "@/lib/google/gsc-ai-client";
import { aiSyncWindow, syncGenerativeAi, upsertAiRows } from "./gsc-ai-sync";
import { getAiPageMetrics, getAiSearchSummary } from "@/lib/ai-search-metrics";

const NOW = new Date("2026-12-10T12:00:00Z");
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
});

afterEach(() => {
  vi.useRealTimers();
});

let n = 0;
async function newSite(gscProperty = "sc-domain:a.example", aiSearchBackfilledFor: string | null = null) {
  const site = await db.site.create({
    data: { userId, domain: `s${++n}.example`, gscProperty, aiSearchBackfilledFor },
  });
  return { id: site.id, userId, gscProperty, aiSearchBackfilledFor };
}

const page = (url: string, date: string, clicks: number, impressions: number): AiRow => ({ page: url, date, clicks, impressions });
const day = (date: string, clicks: number, impressions: number): AiRow => ({ page: null, date, clicks, impressions });

/** A fake API: rows per search type and dimension set, and the calls it got. */
function fakeApi(data: { web?: { pages: AiRow[]; days: AiRow[] }; discover?: { pages: AiRow[]; days: AiRow[] } | Error }) {
  const calls: { searchType: string; dimensions: string[]; startDate: string; endDate: string }[] = [];
  const fetchRows = vi.fn(async (_u: string, _p: string, input: { searchType: "web" | "discover"; dimensions: string[]; startDate: string; endDate: string }) => {
    calls.push({ searchType: input.searchType, dimensions: input.dimensions, startDate: input.startDate, endDate: input.endDate });
    const set = data[input.searchType];
    if (set instanceof Error) throw set;
    if (!set) return [];
    return input.dimensions.length === 2 ? set.pages : set.days;
  });
  return { fetchRows: fetchRows as never, calls };
}

describe("sync window", () => {
  it("backfills from 18 May 2026 and refreshes the last 28 days after that", () => {
    expect(aiSyncWindow(true)).toEqual({ start: "2026-05-18", end: "2026-12-07" });
    expect(aiSyncWindow(false)).toEqual({ start: "2026-11-10", end: "2026-12-07" });
  });

  it("never asks for days before Google has data", () => {
    vi.setSystemTime(new Date("2026-05-20T12:00:00Z"));
    expect(aiSyncWindow(false)).toBeNull();
    vi.setSystemTime(new Date("2026-06-01T12:00:00Z"));
    expect(aiSyncWindow(false)?.start).toBe("2026-05-18");
  });
});

describe("generative AI sync", () => {
  it("backfills a new property, stores pages and daily totals, and marks the backfill done", async () => {
    const site = await newSite();
    const api = fakeApi({
      web: {
        pages: [page("https://a.example/x", "2026-11-03", 2, 40), page("https://a.example/y", "2026-11-03", 0, 10)],
        days: [day("2026-11-03", 2, 45)],
      },
    });

    const result = await syncGenerativeAi(db, site, api.fetchRows);

    expect(result).toMatchObject({ backfill: true, startDate: "2026-05-18", endDate: "2026-12-07" });
    expect(api.calls.map((c) => [c.searchType, c.dimensions.join("+"), c.startDate])).toEqual([
      ["web", "page+date", "2026-05-18"],
      ["web", "date", "2026-05-18"],
      ["discover", "page+date", "2026-05-18"],
      ["discover", "date", "2026-05-18"],
    ]);
    const stored = await db.aiSearchPage.findMany({ where: { siteId: site.id }, orderBy: { url: "asc" } });
    expect(stored.map((r) => [r.url, r.date.toISOString(), r.clicks, r.impressions])).toEqual([
      ["https://a.example/x", "2026-11-03T00:00:00.000Z", 2, 40],
      ["https://a.example/y", "2026-11-03T00:00:00.000Z", 0, 10],
    ]);
    expect(await db.aiSearchDaily.count({ where: { siteId: site.id } })).toBe(1);
    expect((await db.site.findUniqueOrThrow({ where: { id: site.id } })).aiSearchBackfilledFor).toBe(site.gscProperty);
  });

  it("refreshes only the last 28 days once backfilled, and upserts in place", async () => {
    const site = await newSite("sc-domain:a.example", "sc-domain:a.example");
    await syncGenerativeAi(db, site, fakeApi({ web: { pages: [page("https://a.example/x", "2026-11-20", 1, 5)], days: [day("2026-11-20", 1, 5)] } }).fetchRows);
    const api = fakeApi({ web: { pages: [page("https://a.example/x", "2026-11-20", 3, 9)], days: [day("2026-11-20", 3, 9)] } });

    const result = await syncGenerativeAi(db, site, api.fetchRows);

    expect(result.backfill).toBe(false);
    expect(api.calls.every((c) => c.startDate === "2026-11-10")).toBe(true);
    const rows = await db.aiSearchPage.findMany({ where: { siteId: site.id } });
    expect(rows.map((r) => [r.clicks, r.impressions])).toEqual([[3, 9]]);
    const days = await db.aiSearchDaily.findMany({ where: { siteId: site.id } });
    expect(days.map((r) => [r.clicks, r.impressions])).toEqual([[3, 9]]);
  });

  it("writes a repeated key once and runs twice without duplicates", async () => {
    const site = await newSite();
    const rows = [page("https://a.example/x", "2026-11-03", 1, 2), page("https://a.example/x", "2026-11-03", 4, 8)];
    expect(await upsertAiRows(db, site.id, "web", rows)).toBe(1);
    await upsertAiRows(db, site.id, "web", rows);
    const stored = await db.aiSearchPage.findMany({ where: { siteId: site.id } });
    expect(stored.map((r) => [r.clicks, r.impressions])).toEqual([[4, 8]]);
  });

  it("stores nothing and fails nothing when Google sends no rows", async () => {
    const site = await newSite();
    const result = await syncGenerativeAi(db, site, fakeApi({}).fetchRows);
    expect(result.pageRows).toEqual({ web: 0, discover: 0 });
    expect(await db.aiSearchPage.count({ where: { siteId: site.id } })).toBe(0);
    expect((await db.site.findUniqueOrThrow({ where: { id: site.id } })).aiSearchBackfilledFor).toBe(site.gscProperty);
  });

  it("clears the old property's rows and backfills again after a property change", async () => {
    const site = await newSite("sc-domain:new.example", "sc-domain:old.example");
    await upsertAiRows(db, site.id, "web", [page("https://old.example/", "2026-11-01", 5, 50), day("2026-11-01", 5, 50)]);

    await syncGenerativeAi(db, site, fakeApi({ web: { pages: [page("https://new.example/", "2026-11-02", 1, 3)], days: [] } }).fetchRows);

    const urls = (await db.aiSearchPage.findMany({ where: { siteId: site.id } })).map((r) => r.url);
    expect(urls).toEqual(["https://new.example/"]);
    expect(await db.aiSearchDaily.count({ where: { siteId: site.id } })).toBe(0);
  });

  it("keeps Search data when Google refuses Discover for the property", async () => {
    const site = await newSite();
    const api = fakeApi({
      web: { pages: [page("https://a.example/x", "2026-11-03", 1, 2)], days: [] },
      discover: new GscApiError(400, "invalid type"),
    });
    const result = await syncGenerativeAi(db, site, api.fetchRows);
    expect(result.skipped).toEqual({ discover: "invalid type" });
    expect(await db.aiSearchPage.count({ where: { siteId: site.id } })).toBe(1);
  });

  it("writes nothing and keeps the backfill pending when a request fails", async () => {
    const site = await newSite();
    const api = fakeApi({ web: { pages: [page("https://a.example/x", "2026-11-03", 1, 2)], days: [] }, discover: new GscApiError(429, "quota") });
    await expect(syncGenerativeAi(db, site, api.fetchRows)).rejects.toThrow("quota");
    expect(await db.aiSearchPage.count({ where: { siteId: site.id } })).toBe(0);
    expect((await db.site.findUniqueOrThrow({ where: { id: site.id } })).aiSearchBackfilledFor).toBeNull();
  });
});

describe("AI reads", () => {
  it("sums the period per page in Search and uses Google's daily totals for the card", async () => {
    const site = await newSite("sc-domain:a.example", "sc-domain:a.example");
    await upsertAiRows(db, site.id, "web", [
      page("https://a.example/x", "2026-11-20", 2, 30),
      page("https://a.example/x", "2026-11-21", 1, 10),
      page("https://a.example/y", "2026-11-21", 0, 5),
      page("https://a.example/old", "2026-09-01", 9, 90),
      // An answer that showed x and y counts once in the property total.
      day("2026-11-20", 2, 30),
      day("2026-11-21", 1, 12),
      day("2026-09-01", 9, 90),
    ]);
    await upsertAiRows(db, site.id, "discover", [page("https://a.example/d", "2026-11-21", 4, 100), day("2026-11-21", 4, 100)]);

    const perPage = await getAiPageMetrics(site.id, 28);
    expect(Object.fromEntries(perPage)).toEqual({
      "https://a.example/x": { clicks: 3, impressions: 40 },
      "https://a.example/y": { clicks: 0, impressions: 5 },
    });

    const summary = await getAiSearchSummary(site.id, 28);
    expect(summary.synced).toBe(true);
    expect(summary.web).toEqual({ clicks: 3, impressions: 42, ctr: 3 / 42, pages: 2 });
    expect(summary.discover).toEqual({ clicks: 4, impressions: 100, ctr: 0.04 });
  });

  it("reads zeros, not an error, for a site with no AI rows, and says when the first sync is pending", async () => {
    const site = await newSite();
    expect((await getAiPageMetrics(site.id, 28)).size).toBe(0);
    const summary = await getAiSearchSummary(site.id, 28);
    expect(summary).toEqual({
      web: { clicks: 0, impressions: 0, ctr: 0, pages: 0 },
      discover: { clicks: 0, impressions: 0, ctr: 0 },
      synced: false,
    });
  });
});

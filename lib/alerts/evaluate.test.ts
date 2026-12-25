import type { Prisma, PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// The alerts-evaluate job evaluates one site's alerts. Real Prisma client on PGlite.

const holder = vi.hoisted(() => ({ db: null as PrismaClient | null }));
vi.mock("@/lib/db", async () => {
  const { lazyDb } = await import("@/lib/testing/pglite");
  return { db: lazyDb(holder) };
});

// Period totals are stubbed: these tests are about the rules, not the date math behind the periods.
type Period = { clicks: number; impressions: number; avgPosition: number };
const metrics = vi.hoisted(() => ({ current: null as Period | null, previous: null as Period | null }));
vi.mock("@/lib/seo-metrics", () => ({
  getSitePeriodMetrics: async () => {
    const empty = { clicks: 0, impressions: 0, avgPosition: 0 };
    const current = { ...empty, ...metrics.current, avgCtr: 0, uniqueKeywords: 0 };
    const previous = { ...empty, ...metrics.previous, avgCtr: 0, uniqueKeywords: 0 };
    const pct = (a: number, b: number) => (b === 0 ? (a > 0 ? 100 : 0) : ((a - b) / b) * 100);
    return {
      current,
      previous,
      deltas: {
        clicks: pct(current.clicks, previous.clicks),
        impressions: pct(current.impressions, previous.impressions),
        avgPosition: previous.avgPosition - current.avgPosition,
        avgCtr: 0,
      },
    };
  },
}));

import { createTestDb, type TestDb } from "@/lib/testing/pglite";
import { ensureDefaultAlerts, evaluateAlertsForUser } from "./evaluate";
import { lastAlertMessages } from "./last-message";

let t: TestDb;
let db: PrismaClient;

beforeAll(async () => {
  t = await createTestDb();
  db = holder.db = t.db;
  await db.user.create({ data: { id: "u1", email: "demo@quilltab.app" } });
  for (const id of ["s1", "s2"]) {
    await db.site.create({ data: { id, userId: "u1", domain: `${id}.example` } });
    // A poor crawl on both sites: their CRAWL_ISSUES alerts fire.
    await db.crawl.create({ data: { siteId: id, status: "COMPLETED", healthScore: 40, finishedAt: new Date() } });
    await db.alert.create({ data: { userId: "u1", siteId: id, type: "CRAWL_ISSUES", channel: "EMAIL", config: {} } });
  }
}, 120_000);

afterAll(async () => {
  await t?.close();
});

describe("evaluateAlertsForUser", () => {
  it("evaluates only the given site's alerts", async () => {
    const fires = await evaluateAlertsForUser("u1", { siteId: "s1" });
    expect(fires.map((f) => f.siteId)).toEqual(["s1"]);
    const fired = await db.alert.findMany({ where: { lastFired: { not: null } }, select: { siteId: true } });
    expect(fired).toEqual([{ siteId: "s1" }]);
  });

  it("evaluates every site of the user without a site", async () => {
    const fires = await evaluateAlertsForUser("u1");
    expect(fires.map((f) => f.siteId).sort()).toEqual(["s1", "s2"]);
  });
});

describe("NOINDEX_SITEWIDE", () => {
  async function siteWithCrawl(id: string, pages: { statusCode: number; indexable: boolean }[]) {
    await db.site.create({ data: { id, userId: "u1", domain: `${id}.example` } });
    const crawl = await db.crawl.create({ data: { siteId: id, status: "COMPLETED", healthScore: 100, finishedAt: new Date() } });
    await db.auditPage.createMany({
      data: pages.map((p, i) => ({ crawlId: crawl.id, url: `https://${id}.example/${i}`, ...p })),
    });
    await db.alert.create({ data: { userId: "u1", siteId: id, type: "NOINDEX_SITEWIDE", channel: "EMAIL", config: {} } });
  }
  const pages = (noindex: number, indexable: number) => [
    ...Array.from({ length: noindex }, () => ({ statusCode: 200, indexable: false })),
    ...Array.from({ length: indexable }, () => ({ statusCode: 200, indexable: true })),
  ];

  it("fires when at least 80% of the fetched pages are noindex", async () => {
    await siteWithCrawl("n80", [...pages(8, 2), { statusCode: 404, indexable: true }]);
    const fires = await evaluateAlertsForUser("u1", { siteId: "n80" });
    expect(fires).toEqual([
      expect.objectContaining({
        type: "NOINDEX_SITEWIDE",
        message: "On n80.example, 8 of 10 pages are set to noindex, which tells search engines to leave them out. If you did not mean that, remove noindex from them.",
      }),
    ]);
  });

  it("stays quiet below 80% and without fetched pages", async () => {
    await siteWithCrawl("n79", pages(79, 21));
    await siteWithCrawl("n0", [{ statusCode: 500, indexable: false }]);
    expect(await evaluateAlertsForUser("u1", { siteId: "n79" })).toEqual([]);
    expect(await evaluateAlertsForUser("u1", { siteId: "n0" })).toEqual([]);
  });

  it("fires once when a site has the same alert twice", async () => {
    await siteWithCrawl("ndup", pages(5, 0));
    await db.alert.create({ data: { userId: "u1", siteId: "ndup", type: "NOINDEX_SITEWIDE", channel: "EMAIL", config: {} } });
    expect(await evaluateAlertsForUser("u1", { siteId: "ndup" })).toHaveLength(1);
  });

  it("does not fire when the user turned it off", async () => {
    await siteWithCrawl("noff", pages(5, 0));
    await db.alert.updateMany({ where: { siteId: "noff" }, data: { enabled: false } });
    expect(await evaluateAlertsForUser("u1", { siteId: "noff" })).toEqual([]);
  });
});

describe("ensureDefaultAlerts", () => {
  it("gives a new site every default alert, the noindex one included", async () => {
    await db.site.create({ data: { id: "fresh", userId: "u1", domain: "fresh.example" } });
    await ensureDefaultAlerts("u1", "fresh");
    const types = (await db.alert.findMany({ where: { siteId: "fresh" }, select: { type: true } })).map((a) => a.type);
    expect(types.sort()).toEqual(["CRAWL_ISSUES", "NOINDEX_SITEWIDE", "POSITION_CHANGE", "TRAFFIC_DROP", "VITALS_DEGRADED"]);
  });

  it("adds only the new type to a site that has alerts, and keeps one turned off off", async () => {
    // s1 has a CRAWL_ISSUES alert from the setup; turn it off.
    await db.alert.updateMany({ where: { siteId: "s1" }, data: { enabled: false } });
    await ensureDefaultAlerts("u1", "s1", { newTypesOnly: true });
    await ensureDefaultAlerts("u1", "s1", { newTypesOnly: true });
    const rows = await db.alert.findMany({ where: { siteId: "s1" }, select: { type: true, enabled: true } });
    expect(rows).toHaveLength(5);
    expect(rows.find((r) => r.type === "CRAWL_ISSUES")?.enabled).toBe(false);
    expect(rows.find((r) => r.type === "NOINDEX_SITEWIDE")?.enabled).toBe(true);
  });

  it("with newTypesOnly, gives a site without alerts none", async () => {
    await db.site.create({ data: { id: "bare", userId: "u1", domain: "bare.example" } });
    await ensureDefaultAlerts("u1", "bare", { newTypesOnly: true });
    expect(await db.alert.count({ where: { siteId: "bare" } })).toBe(0);
  });
});

describe("TRAFFIC_DROP and POSITION_CHANGE", () => {
  let n = 0;
  /** A fresh site with one alert of the type, and the two periods the evaluation sees. */
  async function evaluate(
    type: "TRAFFIC_DROP" | "POSITION_CHANGE",
    previous: Partial<Period>,
    current: Partial<Period>,
    config: Prisma.InputJsonValue = type === "TRAFFIC_DROP" ? { thresholdPct: -20 } : { thresholdPositions: -2 }
  ) {
    const id = `m${++n}`;
    await db.site.create({ data: { id, userId: "u1", domain: `${id}.example` } });
    await db.alert.create({ data: { userId: "u1", siteId: id, type, channel: "EMAIL", config } });
    metrics.previous = { clicks: 0, impressions: 0, avgPosition: 0, ...previous };
    metrics.current = { clicks: 0, impressions: 0, avgPosition: 0, ...current };
    return evaluateAlertsForUser("u1", { siteId: id });
  }

  it("fires when clicks fall from 100 to 0", async () => {
    const fires = await evaluate("TRAFFIC_DROP", { clicks: 100, impressions: 2000 }, { clicks: 0, impressions: 0 });
    expect(fires).toEqual([expect.objectContaining({ type: "TRAFFIC_DROP", message: `m${n}.example got no clicks from Google in the last 7 days, after 100 clicks in the 7 days before.` })]);
  });

  it("fires when clicks fall from 100 to 4", async () => {
    const fires = await evaluate("TRAFFIC_DROP", { clicks: 100, impressions: 2000 }, { clicks: 4, impressions: 300 });
    expect(fires).toHaveLength(1);
  });

  it("stays quiet when clicks fall from 4 to 0: under the noise floor", async () => {
    expect(await evaluate("TRAFFIC_DROP", { clicks: 4, impressions: 90 }, { clicks: 0, impressions: 40 })).toEqual([]);
  });

  it("stays quiet when both periods are empty", async () => {
    expect(await evaluate("TRAFFIC_DROP", {}, {})).toEqual([]);
    expect(await evaluate("POSITION_CHANGE", {}, {})).toEqual([]);
  });

  it("fires nothing on a first sync: clicks and position 8 with no previous period", async () => {
    const first = { clicks: 50, impressions: 1200, avgPosition: 8 };
    expect(await evaluate("TRAFFIC_DROP", {}, first)).toEqual([]);
    expect(await evaluate("POSITION_CHANGE", {}, first)).toEqual([]);
  });

  it("fires when the average position worsens from 5 to 8 with data in both periods", async () => {
    const fires = await evaluate(
      "POSITION_CHANGE",
      { clicks: 40, impressions: 1000, avgPosition: 5 },
      { clicks: 30, impressions: 900, avgPosition: 8 }
    );
    expect(fires).toEqual([
      expect.objectContaining({
        type: "POSITION_CHANGE",
        message: `On average m${n}.example stands 3 places lower in Google: position 8 over the last 28 days, 5 over the 28 days before.`,
      }),
    ]);
  });

  it("checks with the number the Alerts page writes, also when the config holds none", async () => {
    const before = { clicks: 100, impressions: 2000 };
    const drop = (clicks: number, config: Prisma.InputJsonValue) => evaluate("TRAFFIC_DROP", before, { clicks, impressions: 900 }, config);
    expect(await drop(60, { thresholdPct: -50 })).toEqual([]);
    expect(await drop(50, { thresholdPct: -50 })).toHaveLength(1);
    // What an older version or a script may have left there: the default, 20%.
    for (const config of [{}, { threshold: 20, period: 7 }, { thresholdPct: "much" }, [], "x"] as Prisma.InputJsonValue[]) {
      expect(await drop(81, config)).toEqual([]);
      expect(await drop(80, config)).toHaveLength(1);
    }
  });
});

describe("lastAlertMessages", () => {
  it("gives what an alert said the last time it came, from the site's checks", async () => {
    await db.site.create({ data: { id: "said", userId: "u1", domain: "said.example" } });
    await db.site.create({ data: { id: "other", userId: "u1", domain: "other.example" } });
    const day = (n: number) => new Date(Date.UTC(2026, 11, n, 6));
    const check = (siteId: string, at: Date, fires: { alertId: string; message: string }[]) =>
      db.job.create({
        data: {
          siteId,
          type: "alerts-evaluate",
          status: "SUCCEEDED",
          source: "chain",
          maxAttempts: 3,
          createdAt: at,
          // The check ends a moment after it stamped its alerts.
          result: { fired: fires.length, fires, firedAt: new Date(at.getTime() + 40).toISOString() },
        },
      });
    await check("said", day(20), [{ alertId: "clicks", message: "Older." }]);
    await check("said", day(22), [{ alertId: "clicks", message: "Newer." }, { alertId: "crawl", message: "Crawl health 62/100 on said.example (31 issues)" }]);
    await check("said", day(23), []);
    await check("other", day(24), [{ alertId: "clicks", message: "Another site." }]);
    await check("said", day(10), [{ alertId: "vitals", message: "Not the last time." }]);

    const said = await lastAlertMessages(db, "said", [
      { id: "clicks", lastFired: day(22) },
      // Written before the messages were sentences.
      { id: "crawl", lastFired: day(22) },
      // The check that stamped it is gone.
      { id: "vitals", lastFired: day(21) },
      { id: "never", lastFired: null },
    ]);
    expect([...said]).toEqual([["clicks", "Newer."]]);
  });
});

describe("ensureDefaultAlerts, two calls at once", () => {
  it("adds each default type once", async () => {
    await db.site.create({ data: { id: "race", userId: "u1", domain: "race.example" } });
    await Promise.all([ensureDefaultAlerts("u1", "race"), ensureDefaultAlerts("u1", "race"), ensureDefaultAlerts("u1", "race")]);
    const rows = await db.alert.findMany({ where: { siteId: "race" }, select: { type: true } });
    expect(rows).toHaveLength(5);
    expect(new Set(rows.map((r) => r.type)).size).toBe(5);
  });
});

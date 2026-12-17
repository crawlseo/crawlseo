import type { PrismaClient } from "@prisma/client";
import { createAccessKey } from "@/lib/access-keys";

/*
 * Two users with a site each, for the /api/v1 and MCP tests: Search Console
 * and Bing rows over the last days, a completed and a stale running crawl
 * with issues, and vitals. Only user A's data should ever reach user A's key.
 * Both have MCP turned on; a third user with a key has not.
 */

export const DAY_MS = 86_400_000;

export function daysAgo(n: number): Date {
  const d = new Date(Date.now() - n * DAY_MS);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

export type Fixtures = { keyA: string; keyB: string; keyAId: string; keyOff: string };

export async function seedApiFixtures(db: PrismaClient): Promise<Fixtures> {
  // User A's Google tokens in the legacy plain-text form (read as is), valid
  // for a year, so a URL Inspection reaches the stubbed fetch without a refresh.
  await db.user.create({
    data: { id: "user-a", email: "a@quilltab.app", googleTokens: { accessToken: "test-access-a", refreshToken: "test-refresh-a", expiresAt: Date.now() + 365 * DAY_MS } },
  });
  await db.user.create({ data: { id: "user-b", email: "b@quilltab.app" } });
  await db.user.create({ data: { id: "user-off", email: "off@quilltab.app" } });
  await db.userSettings.createMany({ data: [{ userId: "user-a", mcpEnabled: true }, { userId: "user-b", mcpEnabled: true }] });
  await db.site.create({ data: { id: "site-a", userId: "user-a", domain: "quilltab.app", gscProperty: "sc-domain:quilltab.app", bingSite: "https://quilltab.app/" } });
  await db.site.create({ data: { id: "site-b", userId: "user-b", domain: "secret-b.com", gscProperty: "sc-domain:secret-b.com", bingSite: "https://secret-b.com/" } });

  for (const [siteId, query, url] of [
    ["site-a", "quilltab notes", "https://quilltab.app/"],
    ["site-b", "secret b query", "https://secret-b.com/private"],
  ]) {
    for (let i = 1; i <= 40; i++) {
      await db.keyword.create({ data: { siteId, query, date: daysAgo(i), clicks: 10, impressions: 100, ctr: 0.1, position: 4 } });
      await db.page.create({ data: { siteId, url, date: daysAgo(i), clicks: 10, impressions: 100, ctr: 0.1, position: 4 } });
    }
  }
  // An older query, only inside a date range that goes back far enough.
  await db.keyword.create({ data: { siteId: "site-a", query: "old query", date: daysAgo(100), clicks: 7, impressions: 70, ctr: 0.1, position: 12 } });

  // Bing: daily rows, and weekly query and page rows. One day and one query
  // where Bing left the counters out (null), and an old week outside 28 days.
  for (const siteId of ["site-a", "site-b"]) {
    for (let i = 1; i <= 10; i++) {
      await db.bingDaily.create({ data: { siteId, date: daysAgo(i), clicks: 2, impressions: 20, crawledPages: 5, inIndex: 40, crawlErrors: 1 } });
    }
  }
  await db.bingDaily.create({ data: { siteId: "site-a", date: daysAgo(11), crawledPages: 3 } });
  await db.bingSearchWeekly.createMany({
    data: [
      { siteId: "site-a", kind: "query", key: "quilltab bing", weekEnding: daysAgo(3), clicks: 4, impressions: 100, avgImpressionPosition: 2 },
      { siteId: "site-a", kind: "query", key: "quilltab bing", weekEnding: daysAgo(10), clicks: 2, impressions: 300, avgImpressionPosition: 6 },
      { siteId: "site-a", kind: "query", key: "unmeasured query", weekEnding: daysAgo(3) },
      { siteId: "site-a", kind: "query", key: "old bing query", weekEnding: daysAgo(100), clicks: 9, impressions: 90, avgImpressionPosition: 3 },
      { siteId: "site-a", kind: "page", key: "https://quilltab.app/", weekEnding: daysAgo(3), clicks: 3, impressions: 50, avgImpressionPosition: 4 },
      { siteId: "site-b", kind: "query", key: "secret b bing", weekEnding: daysAgo(3), clicks: 99, impressions: 999, avgImpressionPosition: 1 },
      { siteId: "site-b", kind: "page", key: "https://secret-b.com/private", weekEnding: daysAgo(3), clicks: 99, impressions: 999, avgImpressionPosition: 1 },
    ],
  });

  // Saved keywords: one with Search Console rows, a newer one with none.
  await db.savedKeyword.createMany({
    data: [
      { siteId: "site-a", query: "quilltab notes", createdAt: daysAgo(5) },
      { siteId: "site-a", query: "never seen query", notes: "launch target", createdAt: daysAgo(2) },
      { siteId: "site-b", query: "secret b saved", notes: "secret b note", createdAt: daysAgo(2) },
    ],
  });

  // Index status: indexed since long, not indexed since a week (it was indexed before), and one Google could not inspect.
  await db.indexStatus.createMany({
    data: [
      { siteId: "site-a", url: "https://quilltab.app/", verdict: "PASS", coverageState: "Submitted and indexed", lastCrawlTime: daysAgo(2), googleCanonical: "https://quilltab.app/", userCanonical: "https://quilltab.app/", inspectedAt: daysAgo(1), stateSince: daysAgo(30) },
      { siteId: "site-a", url: "https://quilltab.app/notes", verdict: "NEUTRAL", coverageState: "Crawled - currently not indexed", lastCrawlTime: daysAgo(6), googleCanonical: "https://quilltab.app/other", userCanonical: "https://quilltab.app/notes", inspectedAt: daysAgo(1), stateSince: daysAgo(7) },
      { siteId: "site-a", url: "https://quilltab.app/odd", inspectedAt: daysAgo(2), stateSince: daysAgo(2) },
      { siteId: "site-b", url: "https://secret-b.com/private", verdict: "FAIL", coverageState: "secret b coverage", inspectedAt: daysAgo(1), stateSince: daysAgo(1) },
    ],
  });
  await db.indexStatusChange.createMany({
    data: [
      { siteId: "site-a", url: "https://quilltab.app/notes", fromVerdict: "PASS", fromCoverageState: "Submitted and indexed", toVerdict: "NEUTRAL", toCoverageState: "Crawled - currently not indexed", observedAt: daysAgo(7) },
      { siteId: "site-b", url: "https://secret-b.com/private", fromVerdict: "PASS", toVerdict: "FAIL", toCoverageState: "secret b coverage", observedAt: daysAgo(1) },
    ],
  });

  await db.crawl.create({
    data: { id: "crawl-a1", siteId: "site-a", status: "COMPLETED", startedAt: daysAgo(3), finishedAt: daysAgo(3), pagesFound: 12, issuesFound: 2, healthScore: 88 },
  });
  // RUNNING with no job and no progress for hours: its process is gone.
  await db.crawl.create({
    data: { id: "crawl-a2", siteId: "site-a", status: "RUNNING", startedAt: daysAgo(1), lastProgressAt: daysAgo(1) },
  });
  await db.crawl.create({
    data: { id: "crawl-b1", siteId: "site-b", status: "COMPLETED", startedAt: daysAgo(2), finishedAt: daysAgo(2), pagesFound: 5, issuesFound: 1, healthScore: 50 },
  });
  await db.crawlIssue.createMany({
    data: [
      { crawlId: "crawl-a1", url: "https://quilltab.app/broken", type: "BROKEN_LINK", severity: "CRITICAL", message: "Broken link (404)" },
      { crawlId: "crawl-a1", url: "https://quilltab.app/", type: "MISSING_DESCRIPTION", severity: "WARNING", message: "No meta description" },
      { crawlId: "crawl-a1", url: "https://quilltab.app/", type: "MISSING_SCHEMA", severity: "INFO", message: "summary", details: { kind: "crawl_summary" } },
      { crawlId: "crawl-b1", url: "https://secret-b.com/private", type: "BROKEN_LINK", severity: "CRITICAL", message: "secret b issue" },
    ],
  });
  // Crawled pages with their structured data and social tags: a complete home
  // page, a page without schema or og:image, a page whose og:image is broken,
  // and a noindex page that is not counted.
  const tags = (ogImage: string | null, twitterCard: string | null, ogImageCheck: { status: number } | null = null) => ({
    ogTitle: "Quilltab",
    ogDescription: "Invoicing for freelancers",
    ogImage,
    twitterCard,
    ogImageCheck,
  });
  await db.auditPage.createMany({
    data: [
      {
        crawlId: "crawl-a1",
        url: "https://quilltab.app/",
        statusCode: 200,
        schemaTypes: ["Organization", "WebSite"],
        structuredData: { blocks: 1, errors: [], incomplete: [] },
        socialTags: tags("https://quilltab.app/og.png", "summary_large_image", { status: 200 }),
      },
      {
        crawlId: "crawl-a1",
        url: "https://quilltab.app/notes",
        statusCode: 200,
        schemaTypes: [],
        structuredData: { blocks: 0, errors: [], incomplete: [] },
        socialTags: tags(null, null),
      },
      {
        crawlId: "crawl-a1",
        url: "https://quilltab.app/pricing",
        statusCode: 200,
        schemaTypes: ["Product"],
        structuredData: { blocks: 1, errors: [], incomplete: [{ type: "Product", missing: ["offers, review or aggregateRating"] }] },
        socialTags: tags("https://quilltab.app/missing.png", "summary", { status: 404 }),
      },
      {
        crawlId: "crawl-a1",
        url: "https://quilltab.app/draft",
        statusCode: 200,
        indexable: false,
        noindexSource: "meta",
        schemaTypes: [],
        structuredData: { blocks: 0, errors: [], incomplete: [] },
        socialTags: tags(null, null),
      },
    ],
  });
  await db.vitalsReport.createMany({
    data: [
      { siteId: "site-a", url: "https://quilltab.app/", date: daysAgo(1), device: "MOBILE", lcp: 2.1, cls: 0.05, inp: 180, ttfb: 0.4, perfScore: 91 },
      { siteId: "site-a", url: "https://quilltab.app/", date: daysAgo(1), device: "DESKTOP", lcp: 1.2, cls: 0.01, inp: 90, ttfb: 0.2, perfScore: 98 },
      { siteId: "site-b", url: "https://secret-b.com/", date: daysAgo(1), device: "MOBILE", lcp: 9.9, perfScore: 10 },
    ],
  });

  const a = await createAccessKey(db, "user-a", "laptop");
  const b = await createAccessKey(db, "user-b", "laptop");
  const off = await createAccessKey(db, "user-off", "laptop");
  return { keyA: a.key, keyB: b.key, keyAId: a.id, keyOff: off.key };
}

/** Every row of every table the API reads, to prove a request changed nothing. */
export async function snapshotUserData(db: PrismaClient): Promise<string> {
  const tables = await Promise.all([
    db.user.findMany({ orderBy: { id: "asc" } }),
    db.site.findMany({ orderBy: { id: "asc" } }),
    db.keyword.findMany({ orderBy: { id: "asc" } }),
    db.page.findMany({ orderBy: { id: "asc" } }),
    db.crawl.findMany({ orderBy: { id: "asc" } }),
    db.crawlIssue.findMany({ orderBy: { id: "asc" } }),
    db.auditPage.findMany({ orderBy: { id: "asc" } }),
    db.vitalsReport.findMany({ orderBy: { id: "asc" } }),
    db.savedKeyword.findMany({ orderBy: { id: "asc" } }),
    db.bingDaily.findMany({ orderBy: { id: "asc" } }),
    db.bingSearchWeekly.findMany({ orderBy: { id: "asc" } }),
    db.indexStatus.findMany({ orderBy: { id: "asc" } }),
    db.indexStatusChange.findMany({ orderBy: { id: "asc" } }),
    db.job.findMany({ orderBy: { id: "asc" } }),
    db.alert.findMany({ orderBy: { id: "asc" } }),
    db.userSettings.findMany({ orderBy: { userId: "asc" } }),
    db.accessKey.findMany({ orderBy: { id: "asc" }, select: { id: true, userId: true, name: true, keyHash: true, prefix: true } }),
  ]);
  return JSON.stringify(tables);
}

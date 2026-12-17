import { IssueType, type Crawl, type IssueSeverity, type Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getVisibleIssues, listVisibleIssues } from "@/lib/crawler/issue-filter";
import { NOINDEX_PAGE } from "@/lib/crawler/page-stats";
import { getNoindexWarning } from "@/lib/crawler/noindex-warning";
import { getCrawlTags, matchesTagFilter, TAG_FILTERS } from "@/lib/crawler/tag-summary";
import { INTERRUPTED_MESSAGE, staleCrawlWhere } from "@/lib/crawler/lifecycle";
import { getDailyTraffic, getPeriodCoverage, getSitePeriodMetrics, getTopKeywords, getTopPages } from "@/lib/seo-metrics";
import { getAllOpportunities } from "@/lib/seo-opportunities";
import { gscDate } from "@/lib/google/gsc-date";
import { ReauthRequiredError } from "@/lib/google/google-auth";
import { inspectUrl, propertyCovers, UrlInspectionError } from "@/lib/google/url-inspection-client";
import { ApiError, enumParam, gscPeriodParam, intParam, periodParam } from "./params";

/*
 * The read endpoints of /api/v1. Each one takes the user the key belongs to
 * and reads that user's data only; none of them writes anything.
 */

export type Site = { id: string; domain: string; gscProperty: string | null };

const SEVERITIES: readonly IssueSeverity[] = ["CRITICAL", "WARNING", "INFO"];
const ISSUE_TYPES = Object.values(IssueType);
const DEVICES = ["MOBILE", "DESKTOP"] as const;
const INDEX_STATES = ["INDEXED", "NOT_INDEXED", "UNKNOWN"] as const;

/** The user's site, or 404: someone else's site reads exactly like a missing one. */
export async function ownSite(userId: string, siteId: string): Promise<Site> {
  const site = await db.site.findFirst({
    where: { id: siteId, userId },
    select: { id: true, domain: true, gscProperty: true },
  });
  if (!site) throw new ApiError(404, "Site not found");
  return site;
}

type CrawlRow = Pick<Crawl, "id" | "status" | "startedAt" | "finishedAt" | "pagesFound" | "issuesFound" | "healthScore" | "error">;
const CRAWL_SELECT = {
  id: true,
  status: true,
  startedAt: true,
  finishedAt: true,
  pagesFound: true,
  issuesFound: true,
  healthScore: true,
  error: true,
} as const;

/**
 * A crawl whose process is gone reads as FAILED, as the dashboard shows it
 * once it has marked it. Decided here without writing anything.
 */
async function withStaleAsFailed(crawls: CrawlRow[]): Promise<CrawlRow[]> {
  const active = crawls.filter((c) => c.status === "PENDING" || c.status === "RUNNING").map((c) => c.id);
  if (active.length === 0) return crawls;
  const stale = await db.crawl.findMany({ where: { id: { in: active }, ...staleCrawlWhere() }, select: { id: true } });
  const ids = new Set(stale.map((c) => c.id));
  return crawls.map((c) => (ids.has(c.id) ? { ...c, status: "FAILED", error: INTERRUPTED_MESSAGE } : c));
}

/** The key making the request, so a client can check its key without reading any data. */
export async function keyInfo(keyId: string) {
  const key = await db.accessKey.findUnique({ where: { id: keyId }, select: { name: true, prefix: true, createdAt: true } });
  if (!key) throw new ApiError(401, "Invalid API key");
  return { key };
}

export async function listSites(userId: string) {
  const sites = await db.site.findMany({
    where: { userId },
    select: {
      id: true,
      domain: true,
      gscProperty: true,
      bingSite: true,
      createdAt: true,
      _count: { select: { crawls: true, vitals: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return {
    sites: sites.map(({ _count, ...s }) => ({ ...s, crawls: _count.crawls, vitalsReports: _count.vitals })),
  };
}

export async function siteOverview(site: Site) {
  const [metrics, latestCrawl, latestVitals] = await Promise.all([
    getSitePeriodMetrics(site.id, 28),
    db.crawl.findFirst({ where: { siteId: site.id }, orderBy: { startedAt: "desc" }, select: CRAWL_SELECT }),
    db.vitalsReport.findFirst({ where: { siteId: site.id }, orderBy: { date: "desc" } }),
  ]);
  return {
    site,
    metricsDays: 28,
    metrics,
    latestCrawl: latestCrawl ? (await withStaleAsFailed([latestCrawl]))[0] : null,
    latestVitals: latestVitals && vitalsView(latestVitals),
  };
}

/*
 * Search Console periods: `days` ends on the last complete Google day
 * (Pacific time), the same days the dashboard shows; explicit dates are kept.
 * `coverage` says which of the period's days the stored data covers (a day
 * Google verified as empty counts as covered) and how many were truncated at
 * Google's row limit.
 */

export async function keywords(site: Site, params: URLSearchParams) {
  const { period, startDate, endDate } = gscPeriodParam(params, 28);
  const limit = intParam(params, "limit", 50, 1, 1000);
  const [rows, coverage] = await Promise.all([getTopKeywords(site.id, period, limit), getPeriodCoverage(site.id, period)]);
  return { site, startDate, endDate, coverage, keywords: rows };
}

export async function pages(site: Site, params: URLSearchParams) {
  const { period, startDate, endDate } = gscPeriodParam(params, 28);
  const limit = intParam(params, "limit", 50, 1, 1000);
  const [rows, coverage] = await Promise.all([getTopPages(site.id, period, limit), getPeriodCoverage(site.id, period)]);
  return { site, startDate, endDate, coverage, pages: rows };
}

export async function traffic(site: Site, params: URLSearchParams) {
  const { period, startDate, endDate } = gscPeriodParam(params, 90);
  const [days, coverage] = await Promise.all([getDailyTraffic(site.id, period), getPeriodCoverage(site.id, period)]);
  return { site, startDate, endDate, coverage, days };
}

export async function crawls(site: Site, params: URLSearchParams) {
  const limit = intParam(params, "limit", 10, 1, 100);
  const rows = await db.crawl.findMany({
    where: { siteId: site.id },
    orderBy: { startedAt: "desc" },
    take: limit,
    select: CRAWL_SELECT,
  });
  return { site, crawls: await withStaleAsFailed(rows) };
}

/**
 * Issues of one crawl of the site; crawlId "latest" is the latest completed
 * crawl. noindex pages have no issues and do not count toward the health
 * score; `noindexPages` says how many the crawl kept out (#105).
 * `noindexWarning` is set when at least 80% of the fetched (2xx) pages are
 * noindex, so a clean score is not read as a healthy site; null otherwise.
 */
export async function crawlIssues(site: Site, crawlId: string, params: URLSearchParams) {
  const severity = enumParam(params, "severity", SEVERITIES);
  const type = enumParam(params, "type", ISSUE_TYPES);
  const limit = intParam(params, "limit", 50, 1, 500);
  const crawl = await findCrawl(site, crawlId);
  const [counts, issues, noindexPages, noindexWarning] = await Promise.all([
    getVisibleIssues(db, crawl.id, 0),
    listVisibleIssues(db, { crawlId: crawl.id, severity, type, limit }),
    db.auditPage.count({ where: { crawlId: crawl.id, ...NOINDEX_PAGE } }),
    getNoindexWarning(db, crawl.id),
  ]);
  return {
    site,
    crawl: (await withStaleAsFailed([crawl]))[0],
    total: counts.total,
    bySeverity: counts.bySeverity,
    noindexPages,
    noindexWarning,
    issues,
  };
}

/** One crawl of the site; "latest" is the latest completed crawl. 404 otherwise. */
async function findCrawl(site: Site, crawlId: string): Promise<CrawlRow> {
  const crawl = await db.crawl.findFirst({
    where: crawlId === "latest" ? { siteId: site.id, status: "COMPLETED" } : { id: crawlId, siteId: site.id },
    orderBy: { startedAt: "desc" },
    select: CRAWL_SELECT,
  });
  if (!crawl) throw new ApiError(404, crawlId === "latest" ? "This site has no completed crawl yet" : "Crawl not found");
  return crawl;
}

/**
 * Structured data and social tags of one crawl's pages: a summary over the
 * pages that count (fetched and indexable; noindex and broken pages are not
 * counted), and the pages, in URL order. `filter` keeps the counted pages
 * with that problem: no_schema, invalid_schema (JSON-LD that does not parse
 * or a type without its basics), missing_og, missing_og_image,
 * broken_og_image, missing_twitter_card. `checked` is false for a crawl from
 * before the tags were read.
 */
export async function crawlPages(site: Site, crawlId: string, params: URLSearchParams) {
  const filter = params.get("filter") || undefined;
  if (filter && !(TAG_FILTERS as readonly string[]).includes(filter)) {
    throw new ApiError(400, `filter must be one of ${TAG_FILTERS.join(", ")}`);
  }
  const limit = intParam(params, "limit", 100, 1, 2000);
  const crawl = await findCrawl(site, crawlId);
  const { summary, pages } = await getCrawlTags(db, crawl.id);
  const matching = pages.filter((p) => matchesTagFilter(p, filter as (typeof TAG_FILTERS)[number] | undefined));
  return {
    site,
    crawl: (await withStaleAsFailed([crawl]))[0],
    filter: filter ?? null,
    summary,
    matching: matching.length,
    pages: matching.slice(0, limit),
  };
}

type VitalsRow = {
  url: string;
  date: Date;
  device: string;
  lcp: number | null;
  cls: number | null;
  inp: number | null;
  fid: number | null;
  ttfb: number | null;
  perfScore: number | null;
  speedIndex: number | null;
};

function vitalsView(v: VitalsRow) {
  const { url, date, device, lcp, cls, inp, fid, ttfb, perfScore, speedIndex } = v;
  return { url, date, device, lcp, cls, inp, fid, ttfb, perfScore, speedIndex };
}

export async function vitals(site: Site, params: URLSearchParams) {
  const device = enumParam(params, "device", DEVICES);
  const limit = intParam(params, "limit", 10, 1, 100);
  const reports = await db.vitalsReport.findMany({
    where: { siteId: site.id, ...(device && { device }) },
    orderBy: { date: "desc" },
    take: limit,
  });
  return { site, reports: reports.map(vitalsView) };
}

export async function opportunities(site: Site) {
  return { site, ...(await getAllOpportunities(site.id)) };
}

/** The site's Bing Webmaster property, or 404 when none is connected. */
async function bingProperty(site: Site): Promise<string> {
  const row = await db.site.findUnique({ where: { id: site.id }, select: { bingSite: true } });
  if (!row?.bingSite) throw new ApiError(404, "This site has no Bing Webmaster property connected");
  return row.bingSite;
}

/** Bing rows are stored by day the way Search Console rows are (gscDate). */
function dayRange({ startDate, endDate }: { startDate: string; endDate: string }) {
  return { gte: gscDate(startDate), lte: gscDate(endDate) };
}

/**
 * Bing's daily rows. Only clicks, impressions and crawledPages count that day;
 * inIndex, inLinks and the status-code columns are what Bing knew that day,
 * so they are read per day, never summed. null means Bing did not report it.
 */
export async function bingTraffic(site: Site, params: URLSearchParams) {
  const bingSite = await bingProperty(site);
  const { startDate, endDate } = periodParam(params, 90);
  const rows = await db.bingDaily.findMany({
    where: { siteId: site.id, date: dayRange({ startDate, endDate }) },
    orderBy: { date: "asc" },
    omit: { id: true, siteId: true },
  });
  const days = rows.map(({ date, ...counts }) => ({ date: date.toISOString().slice(0, 10), ...counts }));
  return { site, bingSite, startDate, endDate, days };
}

type BingSearchRow = { key: string; clicks: number | null; impressions: number | null; position: number | null; weeks: number };

/**
 * Bing's weekly query or page rows whose week ends inside the period, summed
 * per query or page. position is weighted by impressions. A total Bing never
 * reported stays null. Sorted by clicks, then impressions.
 */
async function bingSearch(site: Site, params: URLSearchParams, kind: "query" | "page") {
  const bingSite = await bingProperty(site);
  const { startDate, endDate } = periodParam(params, 28);
  const limit = intParam(params, "limit", 50, 1, 1000);
  const rows = await db.bingSearchWeekly.findMany({
    where: { siteId: site.id, kind, weekEnding: dayRange({ startDate, endDate }) },
    select: { key: true, clicks: true, impressions: true, avgImpressionPosition: true },
  });
  const byKey = new Map<string, BingSearchRow & { weighted: number; weight: number }>();
  for (const r of rows) {
    const t = byKey.get(r.key) ?? { key: r.key, clicks: null, impressions: null, position: null, weeks: 0, weighted: 0, weight: 0 };
    if (r.clicks !== null) t.clicks = (t.clicks ?? 0) + r.clicks;
    if (r.impressions !== null) t.impressions = (t.impressions ?? 0) + r.impressions;
    if (r.avgImpressionPosition !== null && r.impressions) {
      t.weighted += r.avgImpressionPosition * r.impressions;
      t.weight += r.impressions;
    }
    t.weeks++;
    byKey.set(r.key, t);
  }
  const totals: BingSearchRow[] = [...byKey.values()]
    .map(({ weighted, weight, ...t }) => ({ ...t, position: weight > 0 ? weighted / weight : null }))
    .sort((a, b) => (b.clicks ?? -1) - (a.clicks ?? -1) || (b.impressions ?? -1) - (a.impressions ?? -1) || a.key.localeCompare(b.key))
    .slice(0, limit);
  return { site, bingSite, startDate, endDate, totals };
}

export async function bingKeywords(site: Site, params: URLSearchParams) {
  const { totals, ...rest } = await bingSearch(site, params, "query");
  return { ...rest, keywords: totals.map(({ key, ...t }) => ({ query: key, ...t })) };
}

export async function bingPages(site: Site, params: URLSearchParams) {
  const { totals, ...rest } = await bingSearch(site, params, "page");
  return { ...rest, pages: totals.map(({ key, ...t }) => ({ url: key, ...t })) };
}
/**
 * The keywords the user saved for the site, newest first, each with its
 * Search Console totals for the period, computed as get_keywords computes
 * them. A saved keyword with no Search Console row in the period has null
 * totals.
 */
export async function savedKeywords(site: Site, params: URLSearchParams) {
  const { period, startDate, endDate } = gscPeriodParam(params, 28);
  const saved = await db.savedKeyword.findMany({
    where: { siteId: site.id },
    orderBy: { createdAt: "desc" },
    select: { query: true, notes: true, createdAt: true },
  });
  const rows = saved.length
    ? await getTopKeywords(site.id, period, saved.length, saved.map((s) => s.query))
    : [];
  const byQuery = new Map(rows.map(({ query, ...totals }) => [query, totals]));
  return {
    site,
    startDate,
    endDate,
    savedKeywords: saved.map((s) => ({
      query: s.query,
      notes: s.notes,
      savedAt: s.createdAt,
      ...(byQuery.get(s.query) ?? { clicks: null, impressions: null, position: null, ctr: null }),
    })),
  };
}

/**
 * Google's live URL Inspection of one URL of the site (index status and last
 * crawl), asked of Google on each request and not stored. It reads only:
 * Google does not re-crawl or index anything for it. Each call counts toward
 * Google's URL Inspection quota for the property.
 */
export async function urlInspection(userId: string, site: Site, params: URLSearchParams) {
  if (!site.gscProperty) throw new ApiError(404, "This site has no Search Console property connected");
  const raw = params.get("url") ?? "";
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ApiError(400, "url must be an absolute http or https URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new ApiError(400, "url must be an absolute http or https URL");
  // Credentials in the URL would be sent on to Google, which also refuses a fragment.
  if (url.username || url.password) throw new ApiError(400, "url must not contain a user name or password");
  url.hash = "";
  if (!propertyCovers(site.gscProperty, url)) {
    throw new ApiError(400, `url is not in this site's Search Console property (${site.gscProperty})`);
  }

  let result;
  try {
    result = (await inspectUrl(userId, site.gscProperty, url.href)).inspectionResult;
  } catch (err) {
    // Not 401, 403 or 429: in /api/v1 those mean the access key or its rate limit.
    if (err instanceof ReauthRequiredError || (err instanceof UrlInspectionError && err.status === 401)) {
      throw new ApiError(409, "The Google connection has expired. Reconnect Google in crawlseo.");
    }
    if (err instanceof UrlInspectionError && err.status === 429) {
      throw new ApiError(503, "Google's URL Inspection quota for this property is used up. Try again later.");
    }
    if (err instanceof UrlInspectionError && err.status === 403) {
      throw new ApiError(502, `Google refused the inspection: the connected Google account has no access to ${site.gscProperty}`);
    }
    if (err instanceof UrlInspectionError && err.status === 400) {
      throw new ApiError(400, "Google cannot inspect this URL");
    }
    if (err instanceof UrlInspectionError) throw new ApiError(502, err.message);
    throw err;
  }
  const s = result?.indexStatusResult ?? {};
  return {
    site,
    url: url.href,
    inspectionResultLink: result?.inspectionResultLink ?? null,
    verdict: s.verdict ?? null,
    coverageState: s.coverageState ?? null,
    robotsTxtState: s.robotsTxtState ?? null,
    indexingState: s.indexingState ?? null,
    lastCrawlTime: s.lastCrawlTime ?? null,
    pageFetchState: s.pageFetchState ?? null,
    crawledAs: s.crawledAs ?? null,
    googleCanonical: s.googleCanonical ?? null,
    userCanonical: s.userCanonical ?? null,
    sitemap: s.sitemap ?? [],
    referringUrls: s.referringUrls ?? [],
  };
}

/** PASS is indexed (as isUrlIndexed counts it), any other verdict is not, no verdict is unknown. */
const INDEX_STATE_WHERE: Record<(typeof INDEX_STATES)[number], Prisma.IndexStatusWhereInput> = {
  INDEXED: { verdict: "PASS" },
  NOT_INDEXED: { AND: [{ verdict: { not: null } }, { verdict: { not: "PASS" } }] },
  UNKNOWN: { verdict: null },
};

/**
 * Google's index status of the site's URLs as the index-status job last
 * stored it (not a live check; inspect_url is that). `counts` cover every
 * stored URL whatever `state` says. Rows come longest in their state first;
 * `stateSince` is when the verdict and coverageState were first seen as they
 * are. `changes` are the last 50 times a URL's verdict or coverageState
 * changed, newest first.
 */
export async function indexStatus(site: Site, params: URLSearchParams) {
  const state = enumParam(params, "state", INDEX_STATES);
  const limit = intParam(params, "limit", 100, 1, 1000);
  const [byVerdict, rows, changes] = await Promise.all([
    db.indexStatus.groupBy({ by: ["verdict"], where: { siteId: site.id }, _count: true, _max: { inspectedAt: true } }),
    db.indexStatus.findMany({
      where: { siteId: site.id, ...(state && INDEX_STATE_WHERE[state]) },
      orderBy: [{ stateSince: "asc" }, { url: "asc" }],
      take: limit,
      omit: { id: true, siteId: true },
    }),
    db.indexStatusChange.findMany({ where: { siteId: site.id }, orderBy: { observedAt: "desc" }, take: 50, omit: { id: true, siteId: true } }),
  ]);
  const counts = { indexed: 0, notIndexed: 0, unknown: 0 };
  let lastInspectedAt: Date | null = null;
  for (const g of byVerdict) {
    counts[g.verdict === null ? "unknown" : g.verdict === "PASS" ? "indexed" : "notIndexed"] += g._count;
    if (g._max.inspectedAt && (!lastInspectedAt || g._max.inspectedAt > lastInspectedAt)) lastInspectedAt = g._max.inspectedAt;
  }
  return { site, counts, lastInspectedAt, rows, changes };
}

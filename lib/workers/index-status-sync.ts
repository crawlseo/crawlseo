import { setTimeout as sleep } from "timers/promises";
import type { PrismaClient } from "@prisma/client";
import { ReauthRequiredError } from "@/lib/google/google-auth";
import { inspectUrl, propertyCovers, UrlInspectionError } from "@/lib/google/url-inspection-client";
import { DAY, indexStatusDailyCap } from "@/lib/jobs/config";
import { JobError } from "@/lib/jobs/types";

/** An indexed URL has the verdict PASS, as isUrlIndexed counts it. */
const INDEXED = "PASS";
/** A URL that left the crawl keeps its row this long before it is deleted. */
const KEEP_GONE_MS = 30 * DAY;
/**
 * The cap counts inspections over this window, and a URL inspected within it
 * is not asked about again. Shorter than a day: the scheduler runs a daily job
 * up to 2 hours early, and a 24-hour window would then see the previous run,
 * use up the cap and skip every other day on a site larger than the cap.
 */
const CAP_WINDOW_MS = 20 * 60 * 60_000;
/** Between calls, so a run stays well under Google's 600 a minute per property. */
const CALL_GAP_MS = 200;

/**
 * Asks Google for the index status of the site's crawled pages and keeps the
 * latest answer per URL (IndexStatus), plus a row (IndexStatusChange) each
 * time the verdict or coverageState changes. A new lastCrawlTime alone is not
 * a change. Runs at most INDEX_STATUS_DAILY_CAP inspections a day: the URLs
 * never inspected first, then the oldest. Each URL is saved right after
 * its call, so a stopped job keeps its work and the next run goes on from it.
 */
export async function syncIndexStatus(
  db: PrismaClient,
  site: { id: string; userId: string; gscProperty: string },
  signal: AbortSignal
) {
  // ponytail: the pages of the latest crawl stand in for the sitemap's URLs (no new outbound request); a page only the sitemap lists is never inspected
  const crawl = await db.crawl.findFirst({
    where: { siteId: site.id, status: "COMPLETED" },
    orderBy: { startedAt: { sort: "desc", nulls: "last" } },
    select: { id: true },
  });
  if (!crawl) return { inspected: 0, reason: "no crawl yet" };

  const pages = await db.auditPage.findMany({
    where: { crawlId: crawl.id, statusCode: 200, indexable: true, redirectUrl: null },
    select: { url: true },
    orderBy: { url: "asc" },
  });
  const covers = (u: string) => {
    try {
      return propertyCovers(site.gscProperty, new URL(u));
    } catch {
      return false;
    }
  };
  const urls = pages.map((p) => p.url).filter(covers);

  const now = Date.now();
  const windowStart = new Date(now - CAP_WINDOW_MS);
  const remaining = indexStatusDailyCap() - (await db.indexStatus.count({ where: { siteId: site.id, inspectedAt: { gte: windowStart } } }));
  if (remaining <= 0) return { inspected: 0, reason: "daily cap reached" };

  const known = new Map((await db.indexStatus.findMany({ where: { siteId: site.id } })).map((r) => [r.url, r]));
  // A page that was indexed goes on being asked about after it leaves the crawl (a 404, a noindex), so its drop is seen.
  const crawled = new Set(urls);
  const stillIndexed = [...known.values()].filter((r) => r.verdict === INDEXED && !crawled.has(r.url) && covers(r.url)).map((r) => r.url);
  const batch = [...urls, ...stillIndexed]
    .filter((u) => {
      const last = known.get(u)?.inspectedAt;
      return !last || last < windowStart;
    })
    .sort((a, b) => (known.get(a)?.inspectedAt.getTime() ?? -1) - (known.get(b)?.inspectedAt.getTime() ?? -1))
    .slice(0, remaining);

  const result: { inspected: number; indexed: number; notIndexed: number; unknown: number; changes: number; stopped?: "quota" } = {
    inspected: 0,
    indexed: 0,
    notIndexed: 0,
    unknown: 0,
    changes: 0,
  };
  for (const [i, url] of batch.entries()) {
    if (i > 0) await sleep(CALL_GAP_MS);
    // Throws the reason the job must stop for; what is saved stays.
    signal.throwIfAborted();
    let s;
    try {
      s = (await inspectUrl(site.userId, site.gscProperty, url, signal)).inspectionResult?.indexStatusResult ?? {};
    } catch (err) {
      signal.throwIfAborted();
      if (err instanceof ReauthRequiredError || (err instanceof UrlInspectionError && err.status === 401)) {
        throw new JobError(err.message, { code: "REAUTH_REQUIRED", permanent: true });
      }
      if (err instanceof UrlInspectionError && err.status === 403) {
        throw new JobError(`Google refused the inspection: the connected Google account has no access to ${site.gscProperty}`, {
          code: "NO_ACCESS",
          permanent: true,
        });
      }
      if (err instanceof UrlInspectionError && err.status === 429) {
        result.stopped = "quota";
        break;
      }
      // Google cannot inspect this URL: kept as unknown, so the rotation moves on.
      if (err instanceof UrlInspectionError && err.status === 400) s = {};
      else throw new JobError(err instanceof UrlInspectionError ? err.message : "Search Console URL Inspection failed");
    }

    // Another process took the job over during the call: this answer must not overwrite its newer one.
    signal.throwIfAborted();
    const at = new Date();
    const verdict = s.verdict ?? null;
    const coverageState = s.coverageState ?? null;
    const prev = known.get(url);
    const from = prev && (prev.verdict !== verdict || prev.coverageState !== coverageState) ? prev : null;
    const data = {
      verdict,
      coverageState,
      indexingState: s.indexingState ?? null,
      lastCrawlTime: s.lastCrawlTime ? new Date(s.lastCrawlTime) : null,
      pageFetchState: s.pageFetchState ?? null,
      robotsTxtState: s.robotsTxtState ?? null,
      googleCanonical: s.googleCanonical ?? null,
      userCanonical: s.userCanonical ?? null,
      inspectedAt: at,
      stateSince: prev && !from ? prev.stateSince : at,
    };
    await db.$transaction([
      db.indexStatus.upsert({
        where: { siteId_url: { siteId: site.id, url } },
        create: { siteId: site.id, url, ...data },
        update: data,
      }),
      ...(from
        ? [
            db.indexStatusChange.create({
              data: {
                siteId: site.id,
                url,
                fromVerdict: from.verdict,
                fromCoverageState: from.coverageState,
                toVerdict: verdict,
                toCoverageState: coverageState,
                observedAt: at,
              },
            }),
          ]
        : []),
    ]);
    result.inspected++;
    if (from) result.changes++;
    if (verdict === null) result.unknown++;
    else if (verdict === INDEXED) result.indexed++;
    else result.notIndexed++;
  }

  // Rows of URLs the crawl no longer has; an empty URL set (a crawl of nothing the property covers) deletes nothing.
  if (urls.length > 0) {
    const cutoff = new Date(now - KEEP_GONE_MS);
    const gone = [...known.values()].filter((r) => !crawled.has(r.url) && r.verdict !== INDEXED && r.inspectedAt < cutoff).map((r) => r.id);
    await db.indexStatus.deleteMany({ where: { id: { in: gone } } });
  }
  return result;
}

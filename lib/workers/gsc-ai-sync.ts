import { randomUUID } from "crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import {
  AI_SEARCH_TYPES,
  fetchGenerativeAiAnalytics,
  GSC_AI_DATA_START,
  GscApiError,
  type AiRow,
  type AiSearchType,
} from "@/lib/google/gsc-ai-client";
import { getDataLagDate, getDateRange } from "@/lib/date-utils";

/*
 * Syncs Google's generative AI performance (scope "generativeAi") into
 * AiSearchPage (per page and day) and AiSearchDaily (property totals per day).
 *
 * The first sync of a property backfills from GSC_AI_DATA_START, the first day
 * Google has. Later syncs refresh the same window as the main GSC sync, the
 * last 28 days up to the lag date, because Google revises recent days.
 * Site.aiSearchBackfilledFor records which property the backfill finished for:
 * a site pointed at another property clears its AI rows and backfills again.
 */

/** Days the daily sync refetches, the same window as the main GSC sync. */
export const AI_REFRESH_DAYS = 28;
/** Rows per INSERT statement. */
const BATCH = 1000;

export type AiSyncSite = {
  id: string;
  userId: string;
  gscProperty: string;
  aiSearchBackfilledFor: string | null;
};

export type AiSyncResult = {
  backfill: boolean;
  startDate: string;
  endDate: string;
  pageRows: Partial<Record<AiSearchType, number>>;
  dayRows: Partial<Record<AiSearchType, number>>;
  /** Search types Google refused for this property (HTTP 400), with its reason. */
  skipped?: Partial<Record<AiSearchType, string>>;
};

type Fetcher = typeof fetchGenerativeAiAnalytics;

/** The date range to fetch, or null when there is no day with data yet. */
export function aiSyncWindow(backfill: boolean, end = getDataLagDate()): { start: string; end: string } | null {
  const recent = getDateRange(AI_REFRESH_DAYS).start;
  const start = backfill || recent < GSC_AI_DATA_START ? GSC_AI_DATA_START : recent;
  return start > end ? null : { start, end };
}

/** Last row wins for a repeated key, so one INSERT never touches a row twice. */
function dedupe(rows: AiRow[]): AiRow[] {
  const byKey = new Map<string, AiRow>();
  for (const row of rows) byKey.set(`${row.page ?? ""}\u0000${row.date}`, row);
  return [...byKey.values()];
}

/**
 * Inserts or updates rows of one search type. The date goes in as text cast
 * to timestamp, so it lands on UTC midnight of the GSC day (as gscDate stores
 * Page.date) whatever the database session's timezone is.
 */
export async function upsertAiRows(
  db: PrismaClient,
  siteId: string,
  searchType: AiSearchType,
  rows: AiRow[]
): Promise<number> {
  const unique = dedupe(rows);
  const pages = unique.filter((r) => r.page !== null);
  const days = unique.filter((r) => r.page === null);

  for (let i = 0; i < pages.length; i += BATCH) {
    const values = pages
      .slice(i, i + BATCH)
      .map(
        (r) =>
          Prisma.sql`(${randomUUID()}, ${siteId}, ${searchType}, ${r.page}, ${r.date}::timestamp(3), ${r.clicks}, ${r.impressions})`
      );
    await db.$executeRaw`
      INSERT INTO "AiSearchPage" ("id", "siteId", "searchType", "url", "date", "clicks", "impressions")
      VALUES ${Prisma.join(values)}
      ON CONFLICT ("siteId", "searchType", "url", "date")
      DO UPDATE SET "clicks" = EXCLUDED."clicks", "impressions" = EXCLUDED."impressions"
    `;
  }

  for (let i = 0; i < days.length; i += BATCH) {
    const values = days
      .slice(i, i + BATCH)
      .map(
        (r) =>
          Prisma.sql`(${randomUUID()}, ${siteId}, ${searchType}, ${r.date}::timestamp(3), ${r.clicks}, ${r.impressions})`
      );
    await db.$executeRaw`
      INSERT INTO "AiSearchDaily" ("id", "siteId", "searchType", "date", "clicks", "impressions")
      VALUES ${Prisma.join(values)}
      ON CONFLICT ("siteId", "searchType", "date")
      DO UPDATE SET "clicks" = EXCLUDED."clicks", "impressions" = EXCLUDED."impressions"
    `;
  }

  return unique.length;
}

export async function syncGenerativeAi(
  db: PrismaClient,
  site: AiSyncSite,
  fetchRows: Fetcher = fetchGenerativeAiAnalytics
): Promise<AiSyncResult> {
  const backfill = site.aiSearchBackfilledFor !== site.gscProperty;
  const window = aiSyncWindow(backfill);
  const result: AiSyncResult = {
    backfill,
    startDate: window?.start ?? "",
    endDate: window?.end ?? "",
    pageRows: {},
    dayRows: {},
  };
  if (!window) return result;

  // Fetch everything first: a failed request leaves the stored rows as they were.
  const fetched: { searchType: AiSearchType; pages: AiRow[]; days: AiRow[] }[] = [];
  for (const searchType of AI_SEARCH_TYPES) {
    const range = { startDate: window.start, endDate: window.end, searchType };
    try {
      const pages = await fetchRows(site.userId, site.gscProperty, { ...range, dimensions: ["page", "date"] });
      const days = await fetchRows(site.userId, site.gscProperty, { ...range, dimensions: ["date"] });
      fetched.push({ searchType, pages, days });
    } catch (err) {
      // Discover is optional: a property Google refuses it for still gets its Search data.
      if (searchType === "discover" && err instanceof GscApiError && err.status === 400) {
        (result.skipped ??= {})[searchType] = err.message;
        continue;
      }
      throw err;
    }
  }

  // A backfill replaces whatever an earlier property or an unfinished backfill left.
  if (backfill) {
    await db.$transaction([
      db.aiSearchPage.deleteMany({ where: { siteId: site.id } }),
      db.aiSearchDaily.deleteMany({ where: { siteId: site.id } }),
    ]);
  }

  for (const { searchType, pages, days } of fetched) {
    result.pageRows[searchType] = await upsertAiRows(db, site.id, searchType, pages);
    result.dayRows[searchType] = await upsertAiRows(db, site.id, searchType, days);
  }

  if (backfill) {
    // Only while the site still points at the property just fetched.
    await db.site.updateMany({
      where: { id: site.id, gscProperty: site.gscProperty },
      data: { aiSearchBackfilledFor: site.gscProperty },
    });
  }

  console.log(
    `[GSC AI Sync] site ${site.id}: ${window.start} to ${window.end}${backfill ? " (backfill)" : ""}, ` +
      AI_SEARCH_TYPES.map((t) => `${t} ${result.pageRows[t] ?? 0} page rows`).join(", ")
  );
  return result;
}

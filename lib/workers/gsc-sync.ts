import { randomUUID } from "crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { db as defaultDb } from "@/lib/db";
import {
  fetchDailyTotals,
  fetchDimensionTotals,
  fetchKeywordDay,
  fetchPageDay,
  gscCall,
  isCount,
  isFiniteNumber,
  type GscCall,
  type KeywordData,
  type QuerySums,
  type RawPageRow,
  type RawSliceRow,
} from "@/lib/google/gsc-client";
import {
  addDays,
  eachDay,
  gscDate,
  isGscDay,
  lastCompleteGscDay,
  pacificToday,
} from "@/lib/google/gsc-date";

/*
 * The Search Console sync.
 *
 * 1. Property totals per day (dimensions ["date"] only) for the last
 *    TOTALS_DAYS days, into GscDailyTotal. Only days Google calls final are
 *    stored; a final day without a row is stored as a verified zero. The
 *    cards, the chart and the /api/v1 overview read these, so a site with
 *    more pages than any row limit still gets its real totals.
 * 2. Page and Keyword detail one day at a time, paging with startRow until
 *    a short page. A day that reaches Google's 50,000 rows is flagged
 *    truncated on its GscDailyTotal row.
 *
 * A day's detail is replaced (old rows deleted, new rows written in one
 * transaction) only when every request for it succeeded, every row checked
 * out and the day was not truncated. Otherwise the rows that checked out are
 * upserted over the old ones and nothing is deleted. A day whose request or
 * write fails keeps its old rows and counts as failed: the import ends
 * "partial", never "complete" with nothing written. A failure of the totals
 * themselves fails the import and the job.
 *
 * Every run leaves a GscImport row with its range, status and counts. The
 * first run for a property (no complete or partial import yet) is a
 * backfill: detail for BACKFILL_DETAIL_DAYS days, so a 28-day period has a
 * fully covered period before it.
 *
 * Hidden (anonymised) queries, OSS-R4 (lib/hidden-queries.ts). Search
 * Console leaves anonymised queries out of every report with the query
 * dimension and keeps them in reports without it. So the sync also stores:
 * - per day, the sum of the query rows (GscDailyTotal.queryClicks), in total
 *   and per page, device and country (GscQuerySlice), set only when that
 *   day's query rows were paged through in full: a row we failed to fetch
 *   looks exactly like an anonymised one, so a capped, rejected or failed
 *   day is recorded as incomplete (null) instead;
 * - device-only and country-only totals per day (GscDimensionTotal): two
 *   requests a run for the whole detail range;
 * - whether the day's Page rows are complete (GscDailyTotal.pagesComplete).
 * The import records whether every day's query rows were complete. The first
 * run that records this (no earlier import has queryComplete set) backfills
 * BACKFILL_DETAIL_DAYS, so the period before is available too.
 */

/** Days of totals each run asks for: two 90-day periods and a few days of slack. One request. */
export const TOTALS_DAYS = 184;
/** Days of Page and Keyword detail a regular run refreshes. */
export const DETAIL_DAYS = 28;
/** Days of detail on the first run for a property: two 28-day periods. */
export const BACKFILL_DETAIL_DAYS = 56;
/** Days fetched at the same time. */
const DETAIL_CONCURRENCY = 4;
/** Rows per INSERT statement. */
const BATCH = 1000;
/** No new day starts this close to the job deadline. */
const DEADLINE_MARGIN_MS = 30_000;

export type ImportStatus = "complete" | "partial" | "failed";

export interface SyncResult {
  success: boolean;
  status: ImportStatus;
  importId?: string;
  backfill: boolean;
  /** Keyword and Page rows written (the job result's old fields). */
  keywordsInserted: number;
  pagesInserted: number;
  /** The detail range (Page and Keyword rows). */
  startDate: string;
  endDate: string;
  /** The final days of totals stored. */
  totalsStartDate: string;
  totalsEndDate: string;
  /** Final days with totals, and how many of them Google reported as zero. */
  daysWithTotals: number;
  daysEmpty: number;
  /** Detail days asked for, saved, truncated by Google's row cap, and not saved. */
  daysTotal: number;
  daysImported: number;
  daysTruncated: number;
  daysFailed: number;
  rowsRejected: number;
  /** Detail days whose query rows were not complete: no hidden share for them. */
  queryDaysIncomplete: number;
  /** The device-only and country-only totals of the detail range were saved. */
  slicesComplete: boolean;
  /** Why days were not saved: the first reason, in plain words. */
  failureReason?: string;
  error?: string;
}

export type SyncOptions = {
  db?: PrismaClient;
  signal?: AbortSignal;
  /** Epoch ms by which the job should be done (serverless). */
  deadline?: number;
  fetchImpl?: typeof fetch;
  now?: Date;
};

/**
 * Syncs GSC data for a specific site after checking that it belongs to the
 * user. Returns success false with the reason instead of throwing.
 */
export async function syncGSCDataForSite(
  userId: string,
  siteId: string,
  opts: SyncOptions = {}
): Promise<SyncResult> {
  const db = opts.db ?? defaultDb;
  try {
    const site = await db.site.findUnique({
      where: { id: siteId },
      select: { userId: true, gscProperty: true },
    });

    if (!site) {
      throw new Error("Site not found");
    }

    if (site.userId !== userId) {
      throw new Error("Unauthorized: Site does not belong to user");
    }

    if (!site.gscProperty) {
      throw new Error("Site does not have GSC property connected");
    }

    return await runGSCSync(userId, siteId, site.gscProperty, opts);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.error(`[GSC Sync] Error syncing site ${siteId}:`, errorMessage);
    return { ...emptyResult(false), success: false, status: "failed", error: errorMessage };
  }
}

function emptyResult(backfill: boolean): SyncResult {
  return {
    success: true,
    status: "complete",
    backfill,
    keywordsInserted: 0,
    pagesInserted: 0,
    startDate: "",
    endDate: "",
    totalsStartDate: "",
    totalsEndDate: "",
    daysWithTotals: 0,
    daysEmpty: 0,
    daysTotal: 0,
    daysImported: 0,
    daysTruncated: 0,
    daysFailed: 0,
    rowsRejected: 0,
    queryDaysIncomplete: 0,
    slicesComplete: false,
  };
}

type TotalDay = { date: string; clicks: number; impressions: number; ctr: number; position: number };

/**
 * The final days of a totals answer. With firstIncompleteDate Google says
 * where unfinished data starts. Without it every returned day is final, but
 * days after the newest row may simply not be processed yet, so the range
 * ends at the newest row or the last complete Google day, whichever is later.
 */
export function finalTotalsEnd(
  rows: { date: unknown }[],
  firstIncompleteDate: string | null,
  rangeEnd: string,
  now: Date
): string {
  let end: string;
  if (firstIncompleteDate && isGscDay(firstIncompleteDate)) {
    end = addDays(firstIncompleteDate, -1);
  } else {
    const newest = rows.reduce<string>((max, r) => (isGscDay(r.date) && r.date > max ? r.date : max), "");
    const fallback = lastCompleteGscDay(now);
    end = newest > fallback ? newest : fallback;
  }
  return end < rangeEnd ? end : rangeEnd;
}

/** A totals row that is safe to store, or null. */
function checkTotal(row: { date: unknown; clicks: unknown; impressions: unknown; ctr: unknown; position: unknown }): TotalDay | null {
  if (!isGscDay(row.date) || !isCount(row.clicks) || !isCount(row.impressions)) return null;
  if (!isFiniteNumber(row.ctr) || !isFiniteNumber(row.position) || row.position < 0) return null;
  return {
    date: row.date,
    clicks: row.clicks,
    impressions: row.impressions,
    ctr: Number(row.ctr.toFixed(4)),
    position: Number(row.position.toFixed(2)),
  };
}

type PageRowOk = { url: string; clicks: number; impressions: number; ctr: number; position: number };

function checkPage(row: RawPageRow, day: string): PageRowOk | null {
  if (typeof row.page !== "string" || !row.page || row.date !== day) return null;
  if (!isCount(row.clicks) || !isCount(row.impressions) || !isFiniteNumber(row.ctr) || !isFiniteNumber(row.position)) {
    return null;
  }
  return {
    url: row.page,
    clicks: row.clicks,
    impressions: row.impressions,
    ctr: Number(row.ctr.toFixed(4)),
    position: Number(row.position.toFixed(2)),
  };
}

/** Last row wins for a repeated key; the dropped ones are counted. */
function dedupe<T>(rows: T[], key: (r: T) => string): { rows: T[]; dropped: number } {
  const byKey = new Map<string, T>();
  for (const r of rows) byKey.set(key(r), r);
  return { rows: [...byKey.values()], dropped: rows.length - byKey.size };
}

function chunks<T>(rows: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += BATCH) out.push(rows.slice(i, i + BATCH));
  return out;
}

/** The date goes in as text cast to timestamp: UTC midnight of the day, whatever the session's time zone. */
async function writeTotals(
  db: PrismaClient,
  siteId: string,
  property: string,
  importId: string,
  days: TotalDay[],
  now: Date
): Promise<void> {
  const stamp = now.toISOString();
  await db.$transaction([
    // Totals of another property the site pointed at before are not this site's totals any more.
    db.gscDailyTotal.deleteMany({ where: { siteId, property: { not: property } } }),
    ...chunks(days).map((batch) => {
      const values = batch.map(
        (d) =>
          Prisma.sql`(${randomUUID()}, ${siteId}, ${d.date}::timestamp(3), ${property}, ${d.clicks}, ${d.impressions}, ${d.ctr}, ${d.position}, ${importId}, ${stamp}::timestamp(3))`
      );
      return db.$executeRaw`
        INSERT INTO "GscDailyTotal" ("id", "siteId", "date", "property", "clicks", "impressions", "ctr", "position", "importId", "updatedAt")
        VALUES ${Prisma.join(values)}
        ON CONFLICT ("siteId", "date") DO UPDATE SET
          "property" = EXCLUDED."property",
          "clicks" = EXCLUDED."clicks",
          "impressions" = EXCLUDED."impressions",
          "ctr" = EXCLUDED."ctr",
          "position" = EXCLUDED."position",
          "importId" = EXCLUDED."importId",
          "updatedAt" = EXCLUDED."updatedAt"
      `;
    }),
  ]);
}

/**
 * Writes one day of Page rows. replace: delete the day's old rows and insert
 * these, all in one transaction. Otherwise upsert and delete nothing.
 */
async function writePageDay(
  db: PrismaClient,
  siteId: string,
  day: string,
  rows: PageRowOk[],
  replace: boolean,
  truncated: boolean,
  now: Date
): Promise<void> {
  const date = gscDate(day);
  const flag = db.gscDailyTotal.updateMany({
    where: { siteId, date },
    // Complete only when the day was replaced: every row fetched, checked and saved.
    data: { pagesTruncated: truncated, pagesComplete: replace, detailImportedAt: now },
  });
  if (replace) {
    await db.$transaction([
      db.page.deleteMany({ where: { siteId, date } }),
      ...chunks(rows).map((batch) => db.page.createMany({ data: batch.map((r) => ({ siteId, date, ...r })) })),
      flag,
    ]);
    return;
  }
  await db.$transaction([
    ...chunks(rows).map((batch) => {
      const values = batch.map(
        (r) =>
          Prisma.sql`(${randomUUID()}, ${siteId}, ${r.url}, ${day}::timestamp(3), ${r.clicks}, ${r.impressions}, ${r.ctr}, ${r.position})`
      );
      return db.$executeRaw`
        INSERT INTO "Page" ("id", "siteId", "url", "date", "clicks", "impressions", "ctr", "position")
        VALUES ${Prisma.join(values)}
        ON CONFLICT ("siteId", "url", "date") DO UPDATE SET
          "clicks" = EXCLUDED."clicks",
          "impressions" = EXCLUDED."impressions",
          "ctr" = EXCLUDED."ctr",
          "position" = EXCLUDED."position"
      `;
    }),
    flag,
  ]);
}

/** The query sums of a day as GscQuerySlice rows. */
function sliceRows(siteId: string, date: Date, sums: QuerySums) {
  const out: { siteId: string; date: Date; dimension: string; key: string; clicks: number; impressions: number }[] = [];
  for (const dimension of ["page", "device", "country"] as const) {
    for (const [key, s] of sums[dimension]) out.push({ siteId, date, dimension, key, clicks: s.clicks, impressions: s.impressions });
  }
  return out;
}

/**
 * As writePageDay, for Keyword rows. In the same transaction it records the
 * day's query sums when the day is replaced (every query row fetched and
 * checked), and clears them otherwise: an incomplete day has no hidden share.
 */
async function writeKeywordDay(
  db: PrismaClient,
  siteId: string,
  day: string,
  rows: KeywordData[],
  replace: boolean,
  truncated: boolean,
  sums: QuerySums,
  now: Date
): Promise<void> {
  const date = gscDate(day);
  const flag = db.gscDailyTotal.updateMany({
    where: { siteId, date },
    data: {
      keywordsTruncated: truncated,
      detailImportedAt: now,
      queryClicks: replace ? sums.total.clicks : null,
      queryImpressions: replace ? sums.total.impressions : null,
    },
  });
  const slices = [
    db.gscQuerySlice.deleteMany({ where: { siteId, date } }),
    ...(replace ? chunks(sliceRows(siteId, date, sums)).map((batch) => db.gscQuerySlice.createMany({ data: batch })) : []),
  ];
  const columns = (r: KeywordData) => ({
    clicks: r.clicks,
    impressions: r.impressions,
    ctr: r.ctr,
    position: r.position,
    page: r.page ?? null,
    device: r.device ?? null,
    country: r.country ?? null,
  });
  if (replace) {
    await db.$transaction([
      db.keyword.deleteMany({ where: { siteId, date } }),
      ...chunks(rows).map((batch) =>
        db.keyword.createMany({ data: batch.map((r) => ({ siteId, date, query: r.query, ...columns(r) })) })
      ),
      ...slices,
      flag,
    ]);
    return;
  }
  await db.$transaction([
    ...chunks(rows).map((batch) => {
      const values = batch.map((r) => {
        const c = columns(r);
        return Prisma.sql`(${randomUUID()}, ${siteId}, ${r.query}, ${day}::timestamp(3), ${c.clicks}, ${c.impressions}, ${c.ctr}, ${c.position}, ${c.page}, ${c.device}, ${c.country})`;
      });
      return db.$executeRaw`
        INSERT INTO "Keyword" ("id", "siteId", "query", "date", "clicks", "impressions", "ctr", "position", "page", "device", "country")
        VALUES ${Prisma.join(values)}
        ON CONFLICT ("siteId", "query", "date") DO UPDATE SET
          "clicks" = EXCLUDED."clicks",
          "impressions" = EXCLUDED."impressions",
          "ctr" = EXCLUDED."ctr",
          "position" = EXCLUDED."position",
          "page" = EXCLUDED."page",
          "device" = EXCLUDED."device",
          "country" = EXCLUDED."country"
      `;
    }),
    ...slices,
    flag,
  ]);
}

type SliceRowOk = { dimension: string; key: string; day: string; clicks: number; impressions: number };

function checkSlice(row: RawSliceRow, dimension: string, start: string, end: string): SliceRowOk | null {
  if (typeof row.key !== "string" || !row.key || !isGscDay(row.date) || row.date < start || row.date > end) return null;
  if (!isCount(row.clicks) || !isCount(row.impressions)) return null;
  return { dimension, key: row.key, day: row.date, clicks: row.clicks, impressions: row.impressions };
}

/**
 * Device-only and country-only totals for the detail range: fetched in full
 * and checked, then the range's old rows are replaced and its days marked
 * complete, in one transaction. Throws (nothing written) when a request
 * fails or a row cannot be read, so a partial answer is never stored.
 */
async function syncSlices(
  db: PrismaClient,
  call: GscCall,
  siteId: string,
  start: string,
  end: string
): Promise<{ fetched: number; written: number }> {
  const [devices, countries] = await Promise.all([
    fetchDimensionTotals(call, start, end, "device"),
    fetchDimensionTotals(call, start, end, "country"),
  ]);
  const raw = [
    ...devices.rows.map((r) => ({ r, dimension: "device" })),
    ...countries.rows.map((r) => ({ r, dimension: "country" })),
  ];
  const checked = raw.map(({ r, dimension }) => checkSlice(r, dimension, start, end));
  const valid = checked.filter((r): r is SliceRowOk => r !== null);
  const { rows, dropped } = dedupe(valid, (r) => `${r.dimension}\u0000${r.key}\u0000${r.day}`);
  if (valid.length !== checked.length || dropped > 0) {
    throw new Error(`Search Console sent ${checked.length - valid.length + dropped} unreadable device or country rows`);
  }
  const range = { gte: gscDate(start), lte: gscDate(end) };
  await db.$transaction([
    db.gscDimensionTotal.deleteMany({ where: { siteId, date: range } }),
    ...chunks(rows).map((batch) =>
      db.gscDimensionTotal.createMany({
        data: batch.map((r) => ({ siteId, date: gscDate(r.day), dimension: r.dimension, key: r.key, clicks: r.clicks, impressions: r.impressions })),
      })
    ),
    db.gscDailyTotal.updateMany({ where: { siteId, date: range }, data: { slicesComplete: true } }),
  ]);
  return { fetched: raw.length, written: rows.length };
}

type DayOutcome = {
  day: string;
  ok: boolean;
  truncated: boolean;
  fetched: number;
  pagesWritten: number;
  keywordsWritten: number;
  rejected: number;
  /** The day's query rows were all fetched, checked and saved: its hidden share is known. */
  queryComplete: boolean;
  reason?: string;
};

function reasonOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Fetches and writes one day of detail. Never throws, except when the job is stopped. */
async function syncDay(
  db: PrismaClient,
  call: GscCall,
  siteId: string,
  day: string,
  write: <T>(fn: () => Promise<T>) => Promise<T>,
  now: Date
): Promise<DayOutcome> {
  const out: DayOutcome = { day, ok: true, truncated: false, fetched: 0, pagesWritten: 0, keywordsWritten: 0, rejected: 0, queryComplete: false };
  const fail = (err: unknown) => {
    if (call.signal?.aborted) throw err;
    out.ok = false;
    out.reason ??= reasonOf(err);
  };

  const [pages, keywords] = await Promise.allSettled([fetchPageDay(call, day), fetchKeywordDay(call, day)]);

  if (pages.status === "rejected") {
    fail(pages.reason);
  } else {
    const checked = pages.value.rows.map((r) => checkPage(r, day));
    const valid = checked.filter((r): r is PageRowOk => r !== null);
    const { rows, dropped } = dedupe(valid, (r) => r.url);
    const rejected = checked.length - valid.length + dropped;
    out.fetched += pages.value.rows.length;
    out.truncated ||= pages.value.truncated;
    out.rejected += rejected;
    const replace = !pages.value.truncated && rejected === 0;
    try {
      await write(() => writePageDay(db, siteId, day, rows, replace, pages.value.truncated, now));
      out.pagesWritten = rows.length;
    } catch (err) {
      out.rejected += rows.length;
      fail(err);
    }
  }

  if (keywords.status === "rejected") {
    fail(keywords.reason);
  } else {
    const { rows, truncated, rejected, sums } = keywords.value;
    out.fetched += rows.length + rejected;
    out.truncated ||= truncated;
    out.rejected += rejected;
    const replace = !truncated && rejected === 0;
    try {
      await write(() => writeKeywordDay(db, siteId, day, rows, replace, truncated, sums, now));
      out.keywordsWritten = rows.length;
      out.queryComplete = replace;
    } catch (err) {
      out.rejected += rows.length;
      fail(err);
    }
  }

  return out;
}

/** Runs fn over items, `limit` at a time, keeping the order of the results. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * Fetches and stores GSC totals and detail for a site whose ownership and
 * GSC property the caller has already checked. Throws when the totals cannot
 * be fetched or saved (ReauthRequiredError included); a failure on some days
 * of detail ends the import "partial" with the counts instead.
 */
export async function runGSCSync(
  userId: string,
  siteId: string,
  gscProperty: string,
  opts: SyncOptions = {}
): Promise<SyncResult> {
  const db = opts.db ?? defaultDb;
  const now = opts.now ?? new Date();
  const totalsEnd = addDays(pacificToday(now), -1);
  const totalsStart = addDays(totalsEnd, -(TOTALS_DAYS - 1));

  const done = await db.gscImport.findFirst({
    where: { siteId, property: gscProperty, status: { in: ["complete", "partial"] } },
    select: { id: true },
  });
  const backfill = !done;
  // The first run that records query completeness fetches the backfill range
  // of detail too, so the hidden share has a period to compare with.
  const queryTracked = done
    ? await db.gscImport.findFirst({
        where: { siteId, property: gscProperty, status: { in: ["complete", "partial"] }, queryComplete: { not: null } },
        select: { id: true },
      })
    : null;
  const detailBackfill = backfill || !queryTracked;
  const call = await gscCall(userId, gscProperty, { signal: opts.signal, fetchImpl: opts.fetchImpl });

  const record = await db.gscImport.create({
    data: {
      siteId,
      property: gscProperty,
      startDate: gscDate(totalsStart),
      endDate: gscDate(totalsEnd),
      backfill,
      status: "running",
    },
    select: { id: true },
  });

  const result: SyncResult = { ...emptyResult(backfill), importId: record.id };
  let rowsFetched = 0;
  let rowsWritten = 0;

  console.log(`[GSC Sync] site ${siteId}: totals ${totalsStart} to ${totalsEnd}${backfill ? " (backfill)" : detailBackfill ? " (hidden queries backfill)" : ""}`);

  try {
    // 1. Property totals.
    const totals = await fetchDailyTotals(call, totalsStart, totalsEnd);
    rowsFetched += totals.rows.length;
    const finalEnd = finalTotalsEnd(totals.rows, totals.firstIncompleteDate, totalsEnd, now);
    const byDay = new Map<string, TotalDay>();
    const badDays = new Set<string>();
    for (const raw of totals.rows) {
      const row = checkTotal(raw);
      if (!row) {
        result.rowsRejected++;
        // A row Google sent for some day that cannot be read: that day is not known to be empty.
        if (isGscDay(raw.date)) badDays.add(raw.date);
        else throw new Error("Search Console sent a daily total without a readable date");
        continue;
      }
      if (row.date < totalsStart || row.date > finalEnd) continue; // not final yet, or outside the range
      byDay.set(row.date, row);
    }
    const finalDays = finalEnd >= totalsStart ? eachDay(totalsStart, finalEnd) : [];
    const totalDays = finalDays
      .filter((d) => !badDays.has(d))
      .map((d) => byDay.get(d) ?? { date: d, clicks: 0, impressions: 0, ctr: 0, position: 0 });

    await writeTotals(db, siteId, gscProperty, record.id, totalDays, now);
    rowsWritten += totalDays.length;
    result.totalsStartDate = totalDays[0]?.date ?? "";
    result.totalsEndDate = totalDays.at(-1)?.date ?? "";
    result.daysWithTotals = totalDays.length;
    result.daysEmpty = totalDays.filter((d) => d.impressions === 0).length;

    // 2. Page and Keyword detail, newest day first, so a run cut short by the deadline keeps the days that matter most.
    const detailDays = finalDays.slice(-(detailBackfill ? BACKFILL_DETAIL_DAYS : DETAIL_DAYS));
    result.startDate = detailDays[0] ?? "";
    result.endDate = detailDays.at(-1) ?? "";
    result.daysTotal = detailDays.length;

    // 3. Device-only and country-only totals of the detail range: two requests.
    let slicesReason: string | undefined;
    if (detailDays.length > 0) {
      if (opts.deadline && Date.now() > opts.deadline - DEADLINE_MARGIN_MS) {
        slicesReason = "the job ran out of time; the next sync fetches it";
      } else {
        try {
          const slices = await syncSlices(db, call, siteId, result.startDate, result.endDate);
          rowsFetched += slices.fetched;
          rowsWritten += slices.written;
          result.slicesComplete = true;
        } catch (err) {
          if (call.signal?.aborted) throw err;
          slicesReason = `device and country totals: ${reasonOf(err)}`;
        }
      }
    }

    // Writes go one at a time: each is a transaction, and they should not wait on each other for a connection.
    let chain: Promise<unknown> = Promise.resolve();
    const write = <T>(fn: () => Promise<T>): Promise<T> => {
      const run = chain.then(fn);
      chain = run.catch(() => {});
      return run;
    };

    const outcomes = await mapLimit([...detailDays].reverse(), DETAIL_CONCURRENCY, async (day): Promise<DayOutcome> => {
      if (opts.deadline && Date.now() > opts.deadline - DEADLINE_MARGIN_MS) {
        return { day, ok: false, truncated: false, fetched: 0, pagesWritten: 0, keywordsWritten: 0, rejected: 0, queryComplete: false, reason: "the job ran out of time; the next sync fetches it" };
      }
      const total = byDay.get(day);
      if (!badDays.has(day) && (!total || total.impressions === 0)) {
        // Google verified no impressions that day: nothing to fetch, and old detail is left as it was.
        // Nothing is hidden on a day without impressions, so its hidden share is known.
        return { day, ok: true, truncated: false, fetched: 0, pagesWritten: 0, keywordsWritten: 0, rejected: 0, queryComplete: true };
      }
      return syncDay(db, call, siteId, day, write, now);
    });

    for (const o of outcomes) {
      rowsFetched += o.fetched;
      rowsWritten += o.pagesWritten + o.keywordsWritten;
      result.pagesInserted += o.pagesWritten;
      result.keywordsInserted += o.keywordsWritten;
      result.rowsRejected += o.rejected;
      if (o.truncated) result.daysTruncated++;
      if (!o.queryComplete) result.queryDaysIncomplete++;
      if (o.ok) result.daysImported++;
      else {
        result.daysFailed++;
        result.failureReason ??= o.reason;
      }
    }

    result.status = result.daysFailed > 0 || badDays.size > 0 || slicesReason ? "partial" : "complete";
    if (!result.failureReason && badDays.size > 0) {
      result.failureReason = `Search Console sent unreadable totals for ${badDays.size} days`;
    }
    result.failureReason ??= slicesReason;

    await db.gscImport.update({
      where: { id: record.id },
      data: {
        status: result.status,
        daysFetched: result.daysWithTotals,
        daysEmpty: result.daysEmpty,
        daysWritten: result.daysImported,
        daysTruncated: result.daysTruncated,
        daysFailed: result.daysFailed,
        rowsFetched,
        rowsWritten,
        rowsRejected: result.rowsRejected,
        queryComplete: result.queryDaysIncomplete === 0,
        queryDaysIncomplete: result.queryDaysIncomplete,
        slicesComplete: result.slicesComplete,
        error: result.failureReason ?? null,
        finishedAt: new Date(),
      },
    });

    console.log(
      `[GSC Sync] site ${siteId}: ${result.status}, ${result.daysWithTotals} days of totals, ` +
        `${result.daysImported}/${result.daysTotal} days of detail (${result.daysTruncated} truncated, ${result.daysFailed} not saved), ` +
        `${result.pagesInserted} page rows, ${result.keywordsInserted} keyword rows, ${result.rowsRejected} rejected, ` +
        `${result.queryDaysIncomplete} days without complete query rows, device and country totals ${result.slicesComplete ? "saved" : "not saved"}`
    );
    return result;
  } catch (err) {
    await db.gscImport
      .update({
        where: { id: record.id },
        data: {
          status: "failed",
          rowsFetched,
          rowsWritten,
          rowsRejected: result.rowsRejected,
          error: reasonOf(err).slice(0, 1000),
          finishedAt: new Date(),
        },
      })
      .catch((e: unknown) => console.error(`[GSC Sync] could not record the failed import ${record.id}:`, e));
    throw err;
  }
}

/**
 * Syncs GSC data for all sites of a user
 */
export async function syncAllUserSites(userId: string): Promise<
  Array<{
    siteId: string;
    domain: string;
    result: SyncResult;
  }>
> {
  const sites = await defaultDb.site.findMany({
    where: { userId },
    select: { id: true, domain: true },
  });

  const results = [];

  for (const site of sites) {
    const result = await syncGSCDataForSite(userId, site.id);
    results.push({
      siteId: site.id,
      domain: site.domain,
      result,
    });
  }

  return results;
}

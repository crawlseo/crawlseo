import { db } from "@/lib/db";
import { calculatePercentChange, getDateRange } from "@/lib/date-utils";
import { dayLabel, daysInRange, gscDate, gscDayEnd, previousRange } from "@/lib/google/gsc-date";

export type PeriodMetrics = {
  clicks: number;
  impressions: number;
  avgPosition: number;
  avgCtr: number;
  uniqueKeywords: number;
};

export type KeywordRow = {
  query: string;
  clicks: number;
  impressions: number;
  position: number;
  ctr: number;
};

export type PageRow = {
  url: string;
  clicks: number;
  impressions: number;
  position: number;
  ctr: number;
};

export type DailyTraffic = {
  date: string;
  clicks: number;
  impressions: number;
};

/** A period: the last N days, or the days from startDate to endDate (YYYY-MM-DD, both included). */
export type Period = number | { startDate: string; endDate: string };

function rangeLabels(period: Period): { start: string; end: string } {
  return typeof period === "number" ? getDateRange(period) : { start: period.startDate, end: period.endDate };
}

function parseRange(period: Period) {
  const { start, end } = rangeLabels(period);
  return { start: gscDate(start), end: gscDayEnd(end) };
}

/** Impression-weighted average position */
function weightedPosition(
  rows: { position: number; impressions: number }[]
): number {
  let weighted = 0;
  let weight = 0;
  for (const row of rows) {
    const w = Math.max(row.impressions, 0);
    weighted += row.position * w;
    weight += w;
  }
  if (weight === 0) {
    const ranked = rows.filter((r) => r.position > 0);
    if (ranked.length === 0) return 0;
    return ranked.reduce((s, r) => s + r.position, 0) / ranked.length;
  }
  return weighted / weight;
}

function aggregatePeriod(
  rows: { clicks: number; impressions: number; position: number }[],
  uniqueKeywords = 0
): PeriodMetrics {
  const clicks = rows.reduce((s, r) => s + r.clicks, 0);
  const impressions = rows.reduce((s, r) => s + r.impressions, 0);
  return {
    clicks,
    impressions,
    avgPosition: weightedPosition(rows),
    avgCtr: impressions > 0 ? clicks / impressions : 0,
    uniqueKeywords,
  };
}

/**
 * Which days of a period the stored data covers. A covered day has a
 * GscDailyTotal row: Google's figures, or a day Google verified as empty
 * (zero impressions). A missing day has no row. A truncated day's page or
 * keyword detail hit Google's 50,000 rows a day; its totals are still whole.
 */
export type PeriodCoverage = {
  startDate: string;
  endDate: string;
  days: number;
  coveredDays: number;
  emptyDays: number;
  missingDays: number;
  truncatedDays: number;
  /** Every day of the period is covered. */
  complete: boolean;
};

/**
 * How the cards compare the two periods:
 * - delta: both periods are fully covered, the change is real;
 * - no-previous: the period before is not fully covered (a first sync);
 * - new-traffic: the period before is a verified zero and traffic appeared;
 * - current-incomplete: the latest days are not in yet.
 * Deltas are 0 unless it is "delta", so nothing reads a first sync as +100%.
 */
export type Comparison = "delta" | "no-previous" | "new-traffic" | "current-incomplete";

/** Where the totals came from: the property totals table, or (before the first sync that fills it) summed Page rows. */
export type TotalsSource = "totals" | "pages";

type SumRow = { date: Date; clicks: number; impressions: number; position: number; pagesTruncated?: boolean; keywordsTruncated?: boolean };

type TotalRow = { date: Date; clicks: number; impressions: number; position: number; pagesTruncated: boolean; keywordsTruncated: boolean };

function coverageOf(
  range: { start: string; end: string },
  rows: { date: Date; impressions: number; truncated?: boolean }[]
): PeriodCoverage {
  const days = daysInRange(range.start, range.end);
  const seen = new Map<string, { impressions: number; truncated: boolean }>();
  for (const r of rows) {
    const day = dayLabel(r.date);
    const prev = seen.get(day);
    seen.set(day, {
      impressions: (prev?.impressions ?? 0) + r.impressions,
      truncated: (prev?.truncated ?? false) || Boolean(r.truncated),
    });
  }
  const coveredDays = seen.size;
  const values = [...seen.values()];
  return {
    startDate: range.start,
    endDate: range.end,
    days,
    coveredDays,
    emptyDays: values.filter((v) => v.impressions === 0).length,
    missingDays: days - coveredDays,
    truncatedDays: values.filter((v) => v.truncated).length,
    complete: coveredDays >= days,
  };
}

async function hasTotals(siteId: string): Promise<boolean> {
  return (await db.gscDailyTotal.findFirst({ where: { siteId }, select: { id: true } })) !== null;
}

async function readTotals(siteId: string, range: { start: string; end: string }): Promise<TotalRow[]> {
  return db.gscDailyTotal.findMany({
    where: { siteId, date: { gte: gscDate(range.start), lte: gscDayEnd(range.end) } },
    select: { date: true, clicks: true, impressions: true, position: true, pagesTruncated: true, keywordsTruncated: true },
    orderBy: { date: "asc" },
  });
}

/** The coverage of a period, from the totals table (or from Page rows before it is filled). */
export async function getPeriodCoverage(
  siteId: string,
  period: Period
): Promise<PeriodCoverage & { source: TotalsSource }> {
  const range = rangeLabels(period);
  if (await hasTotals(siteId)) {
    const rows = await readTotals(siteId, range);
    return {
      ...coverageOf(range, rows.map((r) => ({ ...r, truncated: r.pagesTruncated || r.keywordsTruncated }))),
      source: "totals",
    };
  }
  const rows = await db.page.findMany({
    where: { siteId, date: { gte: gscDate(range.start), lte: gscDayEnd(range.end) } },
    select: { date: true, impressions: true },
  });
  return { ...coverageOf(range, rows), source: "pages" };
}

function uniqueKeywordCount(siteId: string, range: { start: string; end: string }): Promise<number> {
  return db.keyword
    .groupBy({
      by: ["query"],
      where: { siteId, date: { gte: gscDate(range.start), lte: gscDayEnd(range.end) } },
    })
    .then((rows) => rows.length);
}

function comparisonOf(
  source: TotalsSource,
  current: PeriodMetrics,
  previous: PeriodMetrics,
  coverage: { current: PeriodCoverage; previous: PeriodCoverage }
): Comparison {
  if (!coverage.previous.complete) return "no-previous";
  // Summed Page rows cannot tell a verified zero from a day never synced, so they compare as before.
  if (source === "pages") return "delta";
  if (previous.impressions === 0 && previous.clicks === 0 && (current.clicks > 0 || current.impressions > 0)) {
    return "new-traffic";
  }
  if (!coverage.current.complete) return "current-incomplete";
  return "delta";
}

export type SitePeriodMetrics = {
  current: PeriodMetrics;
  previous: PeriodMetrics;
  deltas: {
    clicks: number;
    impressions: number;
    avgPosition: number;
    avgCtr: number;
  };
  /** Added in OSS-R2: where the totals came from, and how the periods compare. */
  source: TotalsSource;
  /** True while the totals are summed Page rows, which can undercount. */
  partial: boolean;
  coverage: { current: PeriodCoverage; previous: PeriodCoverage };
  comparison: Comparison;
};

/**
 * Site totals for the last `days` days and the same number of days before.
 *
 * Totals come from GscDailyTotal: Google's property totals per day, which no
 * row limit and no anonymised query cuts short. Until the first sync after
 * the upgrade fills that table, they are the old sum of Page rows, marked
 * partial (Page rows are capped per request, so the sum can undercount).
 */
export async function getSitePeriodMetrics(siteId: string, days = 28): Promise<SitePeriodMetrics> {
  const currentRange = getDateRange(days);
  const prevRange = previousRange(currentRange);
  const source: TotalsSource = (await hasTotals(siteId)) ? "totals" : "pages";

  const read = (range: { start: string; end: string }): Promise<SumRow[]> =>
    source === "totals" ? readTotals(siteId, range) : readPageSums(siteId, range);
  const [currentRows, previousRows, currentKwCount, previousKwCount] = await Promise.all([
    read(currentRange),
    read(prevRange),
    // Unique keyword count still comes from Keyword: it is genuinely query-level.
    uniqueKeywordCount(siteId, currentRange),
    uniqueKeywordCount(siteId, prevRange),
  ]);

  const current = aggregatePeriod(currentRows, currentKwCount);
  const previous = aggregatePeriod(previousRows, previousKwCount);
  const truncated = (r: SumRow) => Boolean(r.pagesTruncated || r.keywordsTruncated);
  const coverage = {
    current: coverageOf(currentRange, currentRows.map((r) => ({ ...r, truncated: truncated(r) }))),
    previous: coverageOf(prevRange, previousRows.map((r) => ({ ...r, truncated: truncated(r) }))),
  };
  const comparison = comparisonOf(source, current, previous, coverage);
  const comparable = comparison === "delta";

  return {
    current,
    previous,
    deltas: comparable
      ? {
          clicks: calculatePercentChange(current.clicks, previous.clicks),
          impressions: calculatePercentChange(current.impressions, previous.impressions),
          // Positive delta = improved (lower position is better)
          avgPosition: previous.avgPosition > 0 && current.avgPosition > 0 ? previous.avgPosition - current.avgPosition : 0,
          avgCtr: calculatePercentChange(current.avgCtr, previous.avgCtr),
        }
      : { clicks: 0, impressions: 0, avgPosition: 0, avgCtr: 0 },
    source,
    partial: source === "pages",
    coverage,
    comparison,
  };
}

/**
 * The old site totals: Page rows (GSC page-level data, no query dimension, so
 * anonymised queries are in). Used only until GscDailyTotal has rows.
 */
function readPageSums(siteId: string, range: { start: string; end: string }) {
  return db.page.findMany({
    where: { siteId, date: { gte: gscDate(range.start), lte: gscDayEnd(range.end) } },
    select: { date: true, clicks: true, impressions: true, position: true },
  });
}

/**
 * Aggregate keyword rows across the period (sum metrics, weighted position).
 * `queries` keeps only those queries.
 */
export async function getTopKeywords(
  siteId: string,
  period: Period = 28,
  limit = 50,
  queries?: string[]
): Promise<KeywordRow[]> {
  const range = parseRange(period);
  const rows = await db.keyword.findMany({
    where: {
      siteId,
      date: { gte: range.start, lte: range.end },
      ...(queries && { query: { in: queries } }),
    },
    select: {
      query: true,
      clicks: true,
      impressions: true,
      position: true,
    },
  });

  const byQuery = new Map<
    string,
    { clicks: number; impressions: number; weightedPos: number }
  >();

  for (const row of rows) {
    const existing = byQuery.get(row.query) ?? {
      clicks: 0,
      impressions: 0,
      weightedPos: 0,
    };
    existing.clicks += row.clicks;
    existing.impressions += row.impressions;
    existing.weightedPos += row.position * Math.max(row.impressions, 1);
    byQuery.set(row.query, existing);
  }

  return Array.from(byQuery.entries())
    .map(([query, data]) => {
      const weight = Math.max(data.impressions, 1);
      const position = data.weightedPos / weight;
      const ctr = data.impressions > 0 ? data.clicks / data.impressions : 0;
      return {
        query,
        clicks: data.clicks,
        impressions: data.impressions,
        position,
        ctr,
      };
    })
    .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions)
    .slice(0, limit);
}

export async function getTopPages(
  siteId: string,
  period: Period = 28,
  limit = 50
): Promise<PageRow[]> {
  const range = parseRange(period);
  const rows = await db.page.findMany({
    where: {
      siteId,
      date: { gte: range.start, lte: range.end },
    },
    select: {
      url: true,
      clicks: true,
      impressions: true,
      position: true,
    },
  });

  const byUrl = new Map<
    string,
    { clicks: number; impressions: number; weightedPos: number }
  >();

  for (const row of rows) {
    const existing = byUrl.get(row.url) ?? {
      clicks: 0,
      impressions: 0,
      weightedPos: 0,
    };
    existing.clicks += row.clicks;
    existing.impressions += row.impressions;
    existing.weightedPos += row.position * Math.max(row.impressions, 1);
    byUrl.set(row.url, existing);
  }

  return Array.from(byUrl.entries())
    .map(([url, data]) => {
      const weight = Math.max(data.impressions, 1);
      const position = data.weightedPos / weight;
      const ctr = data.impressions > 0 ? data.clicks / data.impressions : 0;
      return {
        url,
        clicks: data.clicks,
        impressions: data.impressions,
        position,
        ctr,
      };
    })
    .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions)
    .slice(0, limit);
}

/**
 * Clicks and impressions per day. From the totals table when it has rows (a
 * day Google verified as empty comes back as zeros; a missing day is left
 * out), otherwise the old sum of Page rows, or Keyword rows without those.
 */
export async function getDailyTraffic(
  siteId: string,
  period: Period = 90
): Promise<DailyTraffic[]> {
  if (await hasTotals(siteId)) {
    const rows = await readTotals(siteId, rangeLabels(period));
    return rows.map((r) => ({ date: dayLabel(r.date), clicks: r.clicks, impressions: r.impressions }));
  }

  const range = parseRange(period);
  const pages = await db.page.findMany({
    where: {
      siteId,
      date: { gte: range.start, lte: range.end },
    },
    select: { date: true, clicks: true, impressions: true },
    orderBy: { date: "asc" },
  });

  const source =
    pages.length > 0
      ? pages
      : await db.keyword.findMany({
          where: {
            siteId,
            date: { gte: range.start, lte: range.end },
          },
          select: { date: true, clicks: true, impressions: true },
          orderBy: { date: "asc" },
        });

  const aggregated = new Map<string, { clicks: number; impressions: number }>();

  for (const row of source) {
    const dateStr = dayLabel(row.date);
    const current = aggregated.get(dateStr) ?? { clicks: 0, impressions: 0 };
    current.clicks += row.clicks;
    current.impressions += row.impressions;
    aggregated.set(dateStr, current);
  }

  return Array.from(aggregated.entries())
    .map(([date, metrics]) => ({ date, ...metrics }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function formatPosition(position: number): string {
  if (!Number.isFinite(position) || position <= 0) return "n/a";
  return position.toFixed(1);
}

export function formatCtr(ctr: number): string {
  return `${(ctr * 100).toFixed(2)}%`;
}

export function formatCompact(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return num.toLocaleString();
}

export function positionBand(position: number): "top3" | "top10" | "top20" | "deep" {
  if (position > 0 && position <= 3) return "top3";
  if (position <= 10) return "top10";
  if (position <= 20) return "top20";
  return "deep";
}

import { db } from "@/lib/db";
import { dayLabel, gscDate, gscDayEnd, previousRange, type DayRange } from "@/lib/google/gsc-date";
import {
  breakdown,
  computeHidden,
  periodDays,
  shareChange,
  type BreakdownRow,
  type DayState,
  type HiddenFigure,
  type PeriodDays,
  type SiteHidden,
  type Sum,
} from "@/lib/hidden-queries-core";

export * from "@/lib/hidden-queries-core";

// Reads the stored Search Console data for the hidden (anonymised) queries
// figures. The method and the computation are in lib/hidden-queries-core.ts.

function between(range: DayRange) {
  return { gte: gscDate(range.start), lte: gscDayEnd(range.end) };
}

async function readDays(siteId: string, range: DayRange): Promise<DayState[]> {
  const rows = await db.gscDailyTotal.findMany({
    where: { siteId, date: between(range) },
    select: {
      date: true,
      clicks: true,
      impressions: true,
      queryClicks: true,
      queryImpressions: true,
      pagesComplete: true,
      slicesComplete: true,
    },
  });
  return rows.map((r) => ({ ...r, date: dayLabel(r.date) }));
}

function activeDates(days: PeriodDays): Date[] {
  return days.active.map((d) => gscDate(d));
}

async function readSlices(
  table: "gscQuerySlice" | "gscDimensionTotal",
  siteId: string,
  dimension: string,
  dates: Date[]
): Promise<Map<string, Sum>> {
  if (dates.length === 0) return new Map();
  const where = { siteId, dimension, date: { in: dates } };
  const rows =
    table === "gscQuerySlice"
      ? await db.gscQuerySlice.groupBy({ by: ["key"], where, _sum: { clicks: true, impressions: true } })
      : await db.gscDimensionTotal.groupBy({ by: ["key"], where, _sum: { clicks: true, impressions: true } });
  return new Map(rows.map((r) => [r.key, { clicks: r._sum.clicks ?? 0, impressions: r._sum.impressions ?? 0 }]));
}


/** Hidden clicks of a site over a period and the one before, with devices and countries. */
export async function getSiteHidden(siteId: string, range: DayRange): Promise<SiteHidden> {
  const prevRange = previousRange(range);
  const [current, previous] = await Promise.all([readDays(siteId, range), readDays(siteId, prevRange)]);
  const days = periodDays(range, current);
  const prevDays = periodDays(prevRange, previous);

  const site = computeHidden({ total: days.total, query: days.query, complete: days.site });
  const prev = computeHidden({ total: prevDays.total, query: prevDays.query, complete: prevDays.site });

  let devices: BreakdownRow[] = [];
  let countries: BreakdownRow[] = [];
  if (days.slices) {
    const dates = activeDates(days);
    const [devTotals, devQueries, ctyTotals, ctyQueries] = await Promise.all([
      readSlices("gscDimensionTotal", siteId, "device", dates),
      readSlices("gscQuerySlice", siteId, "device", dates),
      readSlices("gscDimensionTotal", siteId, "country", dates),
      readSlices("gscQuerySlice", siteId, "country", dates),
    ]);
    devices = breakdown(devTotals, devQueries, true);
    countries = breakdown(ctyTotals, ctyQueries, true);
  }

  return {
    range,
    site,
    previous: prev,
    change: shareChange(site, prev),
    devices,
    countries,
    breakdownAvailable: days.slices,
  };
}

/**
 * Hidden clicks and impressions per page over a period: Page rows against
 * the page's query rows, both counted per page. Pages without query rows are
 * 100% hidden. An empty map with available false when the period is not
 * complete.
 */
export async function getPagesHidden(
  siteId: string,
  range: DayRange
): Promise<{ available: boolean; byUrl: Map<string, HiddenFigure> }> {
  const days = periodDays(range, await readDays(siteId, range));
  if (!days.pages) return { available: false, byUrl: new Map() };
  const dates = activeDates(days);
  if (dates.length === 0) return { available: true, byUrl: new Map() };

  const [pageRows, queries] = await Promise.all([
    db.page.groupBy({ by: ["url"], where: { siteId, date: { in: dates } }, _sum: { clicks: true, impressions: true } }),
    readSlices("gscQuerySlice", siteId, "page", dates),
  ]);
  const byUrl = new Map<string, HiddenFigure>();
  for (const p of pageRows) {
    byUrl.set(
      p.url,
      computeHidden({
        total: { clicks: p._sum.clicks ?? 0, impressions: p._sum.impressions ?? 0 },
        query: queries.get(p.url) ?? { clicks: 0, impressions: 0 },
        complete: true,
        sameAggregation: true,
      })
    );
  }
  return { available: true, byUrl };
}


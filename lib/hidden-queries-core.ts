import { daysInRange, type DayRange } from "@/lib/google/gsc-date";

/*
 * Hidden (anonymised) queries.
 *
 * Search Console keeps rare queries private: it leaves them out of every
 * report that has the query dimension, and keeps their clicks in every report
 * without it. Nobody can see which queries they are. What can be measured
 * exactly is how many clicks they bring, and where:
 *
 * - site:    property totals per day (GscDailyTotal.clicks) minus the sum of
 *            the day's query rows (GscDailyTotal.queryClicks);
 * - page:    the page's Page rows (dimension page) minus its query rows
 *            (GscQuerySlice, dimension page);
 * - device / country: the device-only or country-only rows
 *            (GscDimensionTotal) minus the query rows of that device or
 *            country (GscQuerySlice).
 *
 * Like is compared with like. Query rows are fetched with the page dimension,
 * so their impressions are counted per page; property, device-only and
 * country-only totals count them per property. Those impressions do not
 * subtract, so the site, device and country figures are clicks only. Pages
 * compare page rows with page rows: there impressions are shown too.
 *
 * A row the sync failed to fetch looks exactly like an anonymised one, so a
 * figure is given only when every day of the period has complete data (the
 * sync records it per day). Otherwise it is "not available", never a guess.
 *
 * This file is the pure part (no database), so client components can use it;
 * lib/hidden-queries.ts reads the stored data.
 */

export type Sum = { clicks: number; impressions: number };

export type HiddenFigure =
  | {
      available: true;
      /** Clicks in the report without the query dimension. */
      totalClicks: number;
      /** Clicks the visible query rows add up to. */
      queryClicks: number;
      /** totalClicks minus queryClicks, never below zero. */
      hiddenClicks: number;
      /** hiddenClicks / totalClicks; null when there were no clicks at all. */
      share: number | null;
      /**
       * The query rows added up to more than the total (rounding or late data
       * on one side), so hidden clicks were clamped to zero.
       */
      clamped: boolean;
      /** Only where both sides count impressions the same way (pages). */
      impressions?: { total: number; hidden: number; share: number | null; clamped: boolean };
    }
  | { available: false; reason: "incomplete" };

export const NOT_AVAILABLE: HiddenFigure = { available: false, reason: "incomplete" };

function split(total: number, visible: number): { hidden: number; share: number | null; clamped: boolean } {
  const raw = total - visible;
  const hidden = Math.max(0, raw);
  return { hidden, share: total > 0 ? hidden / total : null, clamped: raw < 0 };
}

/**
 * The one computation: totals without the query dimension against the query
 * rows of the same scope and days. `complete` false gives "not available".
 * `sameAggregation` adds impressions, only for scopes where both sides count
 * them the same way. A scope with clicks and no query rows at all is 100%
 * hidden: a real answer for a small site, not an error.
 */
export function computeHidden(input: {
  total: Sum;
  query: Sum;
  complete: boolean;
  sameAggregation?: boolean;
}): HiddenFigure {
  if (!input.complete) return NOT_AVAILABLE;
  const clicks = split(input.total.clicks, input.query.clicks);
  const figure: HiddenFigure = {
    available: true,
    totalClicks: input.total.clicks,
    queryClicks: input.query.clicks,
    hiddenClicks: clicks.hidden,
    share: clicks.share,
    clamped: clicks.clamped,
  };
  if (input.sameAggregation) {
    const imp = split(input.total.impressions, input.query.impressions);
    figure.impressions = { total: input.total.impressions, hidden: imp.hidden, share: imp.share, clamped: imp.clamped };
  }
  return figure;
}

/** The change in hidden share, in percentage points; null unless both periods have a share. */
export function shareChange(current: HiddenFigure, previous: HiddenFigure): number | null {
  if (!current.available || !previous.available || current.share === null || previous.share === null) return null;
  return (current.share - previous.share) * 100;
}

/* ---------- Which days of a period are complete ---------- */

export type DayState = {
  date: string;
  clicks: number;
  impressions: number;
  queryClicks: number | null;
  queryImpressions: number | null;
  pagesComplete: boolean;
  slicesComplete: boolean;
};

export type PeriodDays = {
  /** Days that count: those with impressions. A verified empty day hides nothing. */
  active: string[];
  /** Every day has totals and complete query rows: the site figure is known. */
  site: boolean;
  /** ...and complete Page rows: page figures are known. */
  pages: boolean;
  /** ...and complete device-only and country-only totals. */
  slices: boolean;
  total: Sum;
  query: Sum;
};

/**
 * Reads a period's days. A day without a totals row (not synced, or not final
 * yet) makes every figure of the period unavailable.
 */
export function periodDays(range: DayRange, days: DayState[]): PeriodDays {
  const covered = new Set(days.map((d) => d.date)).size >= daysInRange(range.start, range.end);
  const active = days.filter((d) => d.clicks > 0 || d.impressions > 0);
  const queryOk = covered && active.every((d) => d.queryClicks !== null && d.queryImpressions !== null);
  return {
    active: active.map((d) => d.date),
    site: queryOk,
    pages: queryOk && active.every((d) => d.pagesComplete),
    slices: queryOk && active.every((d) => d.slicesComplete),
    total: {
      clicks: active.reduce((s, d) => s + d.clicks, 0),
      impressions: active.reduce((s, d) => s + d.impressions, 0),
    },
    query: {
      clicks: active.reduce((s, d) => s + (d.queryClicks ?? 0), 0),
      impressions: active.reduce((s, d) => s + (d.queryImpressions ?? 0), 0),
    },
  };
}

/** Adds rows up per key. */
export function sumByKey(rows: { key: string; clicks: number; impressions: number }[]): Map<string, Sum> {
  const out = new Map<string, Sum>();
  for (const r of rows) {
    const s = out.get(r.key) ?? { clicks: 0, impressions: 0 };
    s.clicks += r.clicks;
    s.impressions += r.impressions;
    out.set(r.key, s);
  }
  return out;
}

export type BreakdownRow = { key: string; figure: HiddenFigure };

/**
 * Hidden clicks per key (device or country): every key with clicks on either
 * side, sorted by total clicks. Unavailable as a whole when the period is.
 */
export function breakdown(totals: Map<string, Sum>, queries: Map<string, Sum>, complete: boolean): BreakdownRow[] {
  if (!complete) return [];
  const keys = new Set([...totals.keys(), ...queries.keys()]);
  return [...keys]
    .map((key) => ({
      key,
      figure: computeHidden({
        total: totals.get(key) ?? { clicks: 0, impressions: 0 },
        query: queries.get(key) ?? { clicks: 0, impressions: 0 },
        complete: true,
      }),
    }))
    .filter((r) => r.figure.available && (r.figure.totalClicks > 0 || r.figure.queryClicks > 0))
    .sort((a, b) => {
      const ta = a.figure.available ? a.figure.totalClicks : 0;
      const tb = b.figure.available ? b.figure.totalClicks : 0;
      return tb - ta || a.key.localeCompare(b.key);
    });
}

export type SiteHidden = {
  range: DayRange;
  site: HiddenFigure;
  previous: HiddenFigure;
  /** Percentage points against the period before; null when either is not available. */
  change: number | null;
  devices: BreakdownRow[];
  countries: BreakdownRow[];
  /** Device and country figures are known for the period. */
  breakdownAvailable: boolean;
};

/* ---------- Display ---------- */

/** "12.3%" for a share; "No clicks" when there were none. */
export function formatShare(share: number | null): string {
  if (share === null) return "No clicks";
  const pct = share * 100;
  return `${pct === 0 || pct === 100 ? pct.toFixed(0) : pct.toFixed(1)}%`;
}

/** What the UI says when a figure is not available. */
export const NOT_AVAILABLE_TEXT = "Not available for this period";

/** The one sentence the Overview shows with the metric. */
export const HIDDEN_EXPLAINER =
  "Search Console keeps rare queries private. Their clicks are in your totals, but no query is shown.";

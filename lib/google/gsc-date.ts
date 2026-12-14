const GSC_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/*
 * The one calendar for Search Console data.
 *
 * Google dates its Search Console days in Pacific time, so "today" is
 * resolved in America/Los_Angeles, whatever the server's time zone is. All
 * other date math happens on day labels ("2026-09-14"), never on local Date
 * objects, and a day is stored as UTC midnight of its label (gscDate). The
 * dashboard, the traffic chart, rank history and /api/v1 all take their
 * default ranges from gscRange. Bing keeps its own calendar.
 *
 * This file has no imports, so client components can use it too.
 */

/** The time zone Google dates Search Console days in. */
export const GSC_TIME_ZONE = "America/Los_Angeles";

/** Days between Pacific today and the newest day the default views end on. */
export const GSC_LAG_DAYS = 3;

const DAY_MS = 86_400_000;

/**
 * Turns a GSC day ("2026-09-14") into the Date stored in Keyword.date and
 * Page.date: UTC midnight of that day, whatever the host timezone is.
 *
 * Every writer must go through this. The unique keys are
 * [siteId, query, date] and [siteId, url, date], so two writers that
 * disagree on the timestamp for the same day store that day twice.
 * The read path (lib/seo-metrics.ts) builds its ranges at T00:00:00.000Z.
 */
export function gscDate(day: string): Date {
  const match = GSC_DATE.exec(day);
  if (!match) {
    throw new Error(`Invalid GSC date "${day}": expected YYYY-MM-DD`);
  }

  const [, y, m, d] = match;
  const date = new Date(`${y}-${m}-${d}T00:00:00.000Z`);

  // The Date constructor rolls 2026-02-30 over to March; reject it instead.
  if (
    Number.isNaN(date.getTime()) ||
    date.getUTCMonth() !== Number(m) - 1 ||
    date.getUTCDate() !== Number(d)
  ) {
    throw new Error(`Invalid GSC date "${day}": no such calendar day`);
  }

  return date;
}

/** True for a real calendar day written YYYY-MM-DD. */
export function isGscDay(day: unknown): day is string {
  if (typeof day !== "string") return false;
  try {
    gscDate(day);
    return true;
  } catch {
    return false;
  }
}

/** The last millisecond of a day label, for inclusive `lte` filters. */
export function gscDayEnd(day: string): Date {
  return new Date(gscDate(day).getTime() + DAY_MS - 1);
}

/** The day label of a stored date (UTC midnight). */
export function dayLabel(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** The day `n` days after `day` (before it when negative). */
export function addDays(day: string, n: number): string {
  return dayLabel(new Date(gscDate(day).getTime() + n * DAY_MS));
}

/** How many days from start to end, both included (0 when end is before start). */
export function daysInRange(start: string, end: string): number {
  return Math.max(0, Math.round((gscDate(end).getTime() - gscDate(start).getTime()) / DAY_MS) + 1);
}

/** Every day label from start to end, both included. */
export function eachDay(start: string, end: string): string[] {
  const out: string[] = [];
  for (let day = start; day <= end; day = addDays(day, 1)) out.push(day);
  return out;
}

const pacificFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: GSC_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Today's date in Google's Search Console calendar (Pacific time). */
export function pacificToday(now: Date = new Date()): string {
  const parts = Object.fromEntries(pacificFormat.formatToParts(now).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * The newest day the default views end on: Pacific today minus the lag.
 * Google finalises a day two to three days after it ends.
 */
export function lastCompleteGscDay(now: Date = new Date()): string {
  return addDays(pacificToday(now), -GSC_LAG_DAYS);
}

export type DayRange = { start: string; end: string };

/** The last `days` days ending on the last complete Google day: exactly `days` labels. */
export function gscRange(days: number, now: Date = new Date()): DayRange {
  const end = lastCompleteGscDay(now);
  return { start: addDays(end, -(days - 1)), end };
}

/** The range of the same length right before `range`. */
export function previousRange(range: DayRange): DayRange {
  const days = daysInRange(range.start, range.end);
  return { start: addDays(range.start, -days), end: addDays(range.start, -1) };
}

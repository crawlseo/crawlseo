/**
 * The period of the date-range pages (Overview, Keywords, Saved keywords, Pages,
 * Opportunities). One picker in the page header, the same options everywhere, and the
 * choice is kept in a cookie so it stays when moving between those pages.
 */
export const PERIOD_OPTIONS = [
  { days: 7, label: "7 days" },
  { days: 28, label: "28 days" },
  { days: 90, label: "3 months" },
] as const;

export type PeriodDays = (typeof PERIOD_OPTIONS)[number]["days"];

export const DEFAULT_PERIOD: PeriodDays = 28;
export const PERIOD_COOKIE = "crawlseo-period";
/** A year: the choice is a preference, not a session. */
export const PERIOD_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** The period a cookie value names, or the default for anything else. */
export function parsePeriod(value: string | undefined | null): PeriodDays {
  const days = Number(value);
  return PERIOD_OPTIONS.some((o) => o.days === days) ? (days as PeriodDays) : DEFAULT_PERIOD;
}

/** "the last 28 days", "the last 3 months": for descriptions under a title. */
export function periodPhrase(days: PeriodDays): string {
  return `the last ${PERIOD_OPTIONS.find((o) => o.days === days)!.label}`;
}

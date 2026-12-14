import { addDays, GSC_LAG_DAYS, gscRange, lastCompleteGscDay, pacificToday } from "@/lib/google/gsc-date";

/*
 * Search Console date helpers. They all read the one GSC calendar in
 * lib/google/gsc-date.ts: today in Pacific time, math on day labels. Bing has
 * its own calendar and does not use these.
 */

export { GSC_LAG_DAYS };

/**
 * Format date to YYYY-MM-DD for Google APIs
 */
export function formatDateForAPI(date: Date): string {
  return date.toISOString().split("T")[0];
}

/**
 * The GSC day N days before Pacific today, YYYY-MM-DD.
 */
export function getDateDaysAgo(days: number): string {
  return addDays(pacificToday(), -days);
}

/**
 * Get date range for the last N days GSC has data for: exactly N dates, ending
 * at the last complete Google day. Period comparisons build the previous
 * period from this start, so ending any later would compare a short period
 * with a full one.
 */
export function getDateRange(days: number): { start: string; end: string } {
  return gscRange(days);
}

/**
 * Calculate percentage change between two values
 */
export function calculatePercentChange(
  current: number,
  previous: number
): number {
  if (previous === 0) return current > 0 ? 100 : 0;
  return Math.round(((current - previous) / previous) * 100 * 100) / 100;
}

/**
 * The last complete Google day (YYYY-MM-DD): Pacific today minus the lag.
 */
export function getDataLagDate(): string {
  return lastCompleteGscDay();
}

/**
 * Format large numbers with K/M suffix
 */
export function formatLargeNumber(num: number): string {
  if (num >= 1000000) {
    return (num / 1000000).toFixed(1) + "M";
  }
  if (num >= 1000) {
    return (num / 1000).toFixed(1) + "K";
  }
  return num.toString();
}

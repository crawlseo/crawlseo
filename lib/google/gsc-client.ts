import { getAccessToken } from "./google-auth";
import { aggregateByQueryAndDate } from "./aggregate";
import { GscApiError } from "./gsc-ai-client";
import type { KeywordData } from "./types";
export type { KeywordData } from "./types";

const GSC_API_BASE = "https://www.googleapis.com/webmasters/v3";

/** Rows per request: the API maximum. */
export const GSC_ROW_LIMIT = 25_000;

/**
 * Google returns at most this many rows per day and search type, whatever
 * startRow asks for. A day that reaches it may have had more: truncated.
 */
export const GSC_DAILY_ROW_CAP = 50_000;

/** One Search Console request, body read included. */
export const GSC_REQUEST_TIMEOUT_MS = 60_000;

interface GSCProperty {
  siteUrl: string;
  permissionLevel: string;
}

interface SearchAnalyticsRow {
  keys?: unknown;
  clicks?: unknown;
  impressions?: unknown;
  ctr?: unknown;
  position?: unknown;
}

/** What every Search Console request of one sync shares. */
export type GscCall = {
  accessToken: string;
  siteUrl: string;
  /** The job's abort signal; each request also has its own timeout. */
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
};

/** A call for a user, with a fresh access token. Throws ReauthRequiredError. */
export async function gscCall(
  userId: string,
  siteUrl: string,
  opts: { signal?: AbortSignal; fetchImpl?: typeof fetch } = {}
): Promise<GscCall> {
  return { accessToken: await getAccessToken(userId), siteUrl, ...opts };
}

/**
 * Lists all Google Search Console properties for a user
 */
export async function listGSCProperties(
  userId: string
): Promise<GSCProperty[]> {
  const accessToken = await getAccessToken(userId);

  const response = await fetch(`${GSC_API_BASE}/sites`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    signal: AbortSignal.timeout(GSC_REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(
      `Failed to list GSC properties: ${response.status} ${response.statusText}${
        body ? `: ${body.slice(0, 500)}` : ""
      }`
    );
  }

  const data = (await response.json()) as { siteEntry?: GSCProperty[] };

  return data.siteEntry || [];
}

type QueryAnswer = { rows: SearchAnalyticsRow[]; firstIncompleteDate: string | null };

/**
 * One searchanalytics.query request. The timeout and the job's signal both
 * cover reading the body, so a stalled answer cannot hold a job slot.
 */
async function query(call: GscCall, body: Record<string, unknown>): Promise<QueryAnswer> {
  const signal = AbortSignal.any([
    AbortSignal.timeout(GSC_REQUEST_TIMEOUT_MS),
    ...(call.signal ? [call.signal] : []),
  ]);
  const response = await (call.fetchImpl ?? fetch)(
    `${GSC_API_BASE}/sites/${encodeURIComponent(call.siteUrl)}/searchAnalytics/query`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${call.accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    }
  );

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    const what = response.status === 429 ? "Search Console quota exhausted" : "Search Console request failed";
    throw new GscApiError(
      response.status,
      `${what}: ${response.status} ${response.statusText}${text ? `: ${text.slice(0, 300)}` : ""}`
    );
  }

  const data = (await response.json()) as { rows?: unknown; metadata?: { firstIncompleteDate?: unknown } } | null;
  const rows = Array.isArray(data?.rows) ? (data.rows as SearchAnalyticsRow[]) : [];
  const first = data?.metadata?.firstIncompleteDate;
  return { rows, firstIncompleteDate: typeof first === "string" ? first : null };
}

/** One day of property totals. */
export type DailyTotalRow = {
  date: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
};

/** A raw row as Google sent it: numbers are checked by the caller before anything is stored. */
export type RawTotalRow = { date: unknown; clicks: unknown; impressions: unknown; ctr: unknown; position: unknown };

/**
 * Property totals per day: dimensions ["date"] only, so no page or query
 * splits them and no row limit cuts them (one row per day). dataState "all"
 * makes Google say which days are not final yet (firstIncompleteDate): the
 * caller stores only the days before it.
 */
export async function fetchDailyTotals(
  call: GscCall,
  startDate: string,
  endDate: string
): Promise<{ rows: RawTotalRow[]; firstIncompleteDate: string | null }> {
  const rows: RawTotalRow[] = [];
  let firstIncompleteDate: string | null = null;
  for (let startRow = 0; ; startRow += GSC_ROW_LIMIT) {
    const answer = await query(call, {
      startDate,
      endDate,
      dimensions: ["date"],
      dataState: "all",
      rowLimit: GSC_ROW_LIMIT,
      startRow,
    });
    firstIncompleteDate ??= answer.firstIncompleteDate;
    for (const row of answer.rows) {
      const keys = Array.isArray(row.keys) ? row.keys : [];
      rows.push({ date: keys[0], clicks: row.clicks, impressions: row.impressions, ctr: row.ctr, position: row.position });
    }
    if (answer.rows.length < GSC_ROW_LIMIT) break;
  }
  return { rows, firstIncompleteDate };
}

/** Every row of one day for these dimensions, and whether Google's daily cap cut it short. */
export type DayRows<T> = { rows: T[]; truncated: boolean; requests: number };

/**
 * Pages through one day with startRow until a page comes back short. A day
 * that reaches GSC_DAILY_ROW_CAP is truncated: Google returns nothing past
 * it, so more rows may exist. Any failed request fails the whole day, so the
 * caller never mistakes a partial day for a complete one.
 */
async function fetchDay(
  call: GscCall,
  day: string,
  dimensions: string[]
): Promise<DayRows<SearchAnalyticsRow>> {
  const rows: SearchAnalyticsRow[] = [];
  let requests = 0;
  for (let startRow = 0; ; startRow += GSC_ROW_LIMIT) {
    const answer = await query(call, {
      startDate: day,
      endDate: day,
      dimensions,
      rowLimit: GSC_ROW_LIMIT,
      startRow,
    });
    requests++;
    rows.push(...answer.rows);
    if (answer.rows.length < GSC_ROW_LIMIT) return { rows, truncated: false, requests };
    if (rows.length >= GSC_DAILY_ROW_CAP) return { rows, truncated: true, requests };
  }
}

/** A raw page row: checked by the caller before it is stored. */
export type RawPageRow = { page: unknown; date: unknown; clicks: unknown; impressions: unknown; ctr: unknown; position: unknown };

/** Page detail of one day (dimensions page and date). */
export async function fetchPageDay(call: GscCall, day: string): Promise<DayRows<RawPageRow>> {
  const result = await fetchDay(call, day, ["page", "date"]);
  return {
    ...result,
    rows: result.rows.map((row) => {
      const keys = Array.isArray(row.keys) ? row.keys : [];
      return { page: keys[0], date: keys[1], clicks: row.clicks, impressions: row.impressions, ctr: row.ctr, position: row.position };
    }),
  };
}

const KEYWORD_DIMENSIONS = ["query", "page", "date", "device", "country"];

/** Clicks and impressions added up. */
export type Sum = { clicks: number; impressions: number };

/**
 * The query rows of one day added up, before they are collapsed per query:
 * in total and per landing page, device and country. Compared with the rows
 * without the query dimension, these give the hidden (anonymised) share.
 */
export type QuerySums = {
  total: Sum;
  page: Map<string, Sum>;
  device: Map<string, Sum>;
  country: Map<string, Sum>;
};

function addTo(map: Map<string, Sum>, key: string | null | undefined, row: Sum) {
  if (!key) return;
  const s = map.get(key) ?? { clicks: 0, impressions: 0 };
  s.clicks += row.clicks;
  s.impressions += row.impressions;
  map.set(key, s);
}

/** Adds up query rows of one day (each row one query, page, device and country). */
export function sumQueryRows(rows: KeywordData[]): QuerySums {
  const sums: QuerySums = { total: { clicks: 0, impressions: 0 }, page: new Map(), device: new Map(), country: new Map() };
  for (const r of rows) {
    sums.total.clicks += r.clicks;
    sums.total.impressions += r.impressions;
    addTo(sums.page, r.page, r);
    addTo(sums.device, r.device, r);
    addTo(sums.country, r.country, r);
  }
  return sums;
}

/**
 * Keyword detail of one day: Google splits a query across pages, devices and
 * countries, and those slices are added up per query (aggregateByQueryAndDate).
 * Rows with a missing query or non-numeric counts are dropped and counted.
 */
export async function fetchKeywordDay(
  call: GscCall,
  day: string
): Promise<DayRows<KeywordData> & { rejected: number; sums: QuerySums }> {
  const result = await fetchDay(call, day, KEYWORD_DIMENSIONS);
  const parsed: KeywordData[] = [];
  let rejected = 0;
  for (const row of result.rows) {
    const keys = Array.isArray(row.keys) ? row.keys : [];
    const [query, page, date, device, country] = keys;
    if (
      typeof query !== "string" ||
      date !== day ||
      !isCount(row.clicks) ||
      !isCount(row.impressions) ||
      !isFiniteNumber(row.ctr) ||
      !isFiniteNumber(row.position)
    ) {
      rejected++;
      continue;
    }
    parsed.push({
      query,
      page: typeof page === "string" ? page : undefined,
      device: typeof device === "string" ? device : undefined,
      country: typeof country === "string" ? country : undefined,
      clicks: row.clicks,
      impressions: row.impressions,
      ctr: Number(row.ctr.toFixed(4)),
      position: Number(row.position.toFixed(2)),
      date: day,
    });
  }
  return {
    rows: aggregateByQueryAndDate(parsed),
    truncated: result.truncated,
    requests: result.requests,
    rejected,
    sums: sumQueryRows(parsed),
  };
}

/** A raw row of a device-only or country-only report: checked by the caller. */
export type RawSliceRow = { key: unknown; date: unknown; clicks: unknown; impressions: unknown };

/**
 * Rows without the query dimension, split by device or by country, per day
 * over a range (dimensions [dimension, "date"]). Anonymised queries are in
 * these. One request covers the whole range (a few devices, at most some 250
 * countries a day); it still pages with startRow until a short page, and any
 * failed request fails the whole fetch, so a partial answer is never stored.
 */
export async function fetchDimensionTotals(
  call: GscCall,
  startDate: string,
  endDate: string,
  dimension: "device" | "country"
): Promise<{ rows: RawSliceRow[]; requests: number }> {
  const rows: RawSliceRow[] = [];
  let requests = 0;
  for (let startRow = 0; ; startRow += GSC_ROW_LIMIT) {
    const answer = await query(call, {
      startDate,
      endDate,
      dimensions: [dimension, "date"],
      rowLimit: GSC_ROW_LIMIT,
      startRow,
    });
    requests++;
    for (const row of answer.rows) {
      const keys = Array.isArray(row.keys) ? row.keys : [];
      rows.push({ key: keys[0], date: keys[1], clicks: row.clicks, impressions: row.impressions });
    }
    if (answer.rows.length < GSC_ROW_LIMIT) return { rows, requests };
  }
}

export function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

/** A whole, non-negative count. */
export function isCount(v: unknown): v is number {
  return isFiniteNumber(v) && v >= 0 && Number.isInteger(v);
}

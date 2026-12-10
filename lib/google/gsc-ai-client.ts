import { getAccessToken } from "./google-auth";

/*
 * Google's generative AI performance data: searchanalytics.query with the
 * request body field `scope: "generativeAi"` (announced 9 Dec 2026). It covers
 * AI Overviews and AI Mode in Search (type "web") and generative AI features
 * in Discover (type "discover"). Google returns clicks, impressions and CTR
 * only: no query dimension and no position. No rows means no AI impressions
 * for the period, not an error.
 *
 * The app calls the REST endpoint with fetch, as gsc-client.ts does, so the
 * new field goes straight into the JSON body; no client library change.
 */

const GSC_API_BASE = "https://www.googleapis.com/webmasters/v3";

/** The first day Google has generative AI data for. */
export const GSC_AI_DATA_START = "2026-05-18";

/** Search types the generativeAi scope accepts that the app stores. */
export const AI_SEARCH_TYPES = ["web", "discover"] as const;
export type AiSearchType = (typeof AI_SEARCH_TYPES)[number];

/** Rows per request: the API maximum. */
export const AI_ROW_LIMIT = 25_000;

export type AiDimensions = ["page", "date"] | ["date"];

export interface AiRequestInput {
  startDate: string;
  endDate: string;
  searchType: AiSearchType;
  dimensions: AiDimensions;
  startRow?: number;
  rowLimit?: number;
}

/** One row of generative AI data. `page` is null for property totals (dimensions ["date"]). */
export interface AiRow {
  page: string | null;
  date: string;
  clicks: number;
  impressions: number;
}

/** The searchanalytics.query body for one page of generative AI rows. */
export function buildGenerativeAiRequest(input: AiRequestInput) {
  return {
    startDate: input.startDate,
    endDate: input.endDate,
    type: input.searchType,
    scope: "generativeAi",
    dimensions: [...input.dimensions],
    rowLimit: input.rowLimit ?? AI_ROW_LIMIT,
    startRow: input.startRow ?? 0,
  };
}

type RawRow = { keys?: unknown; clicks?: unknown; impressions?: unknown };

const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);

/**
 * Turns a response into rows. A response without `rows` (or with an empty
 * list) is zero rows: the property had no AI impressions in the period.
 */
export function parseGenerativeAiRows(data: unknown, dimensions: AiDimensions): AiRow[] {
  const rows = (data as { rows?: unknown } | null)?.rows;
  if (!Array.isArray(rows)) return [];
  const out: AiRow[] = [];
  for (const row of rows as RawRow[]) {
    const keys = Array.isArray(row?.keys) ? (row.keys as unknown[]) : [];
    const [page, date] = dimensions.length === 2 ? [keys[0], keys[1]] : [null, keys[0]];
    if (typeof date !== "string") continue;
    if (dimensions.length === 2 && (typeof page !== "string" || !page)) continue;
    out.push({
      page: (page as string | null) ?? null,
      date,
      clicks: count(row.clicks),
      impressions: count(row.impressions),
    });
  }
  return out;
}

/** A non-2xx answer from the API, with its status for the caller to decide on. */
export class GscApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "GscApiError";
    this.status = status;
  }
}

/**
 * Every generative AI row for one search type and date range, paging with
 * startRow until a page comes back short. Throws GscApiError on an HTTP error
 * (429 when the quota is spent) and ReauthRequiredError from getAccessToken;
 * the job queue retries with its backoff.
 */
export async function fetchGenerativeAiAnalytics(
  userId: string,
  siteUrl: string,
  input: Omit<AiRequestInput, "startRow" | "rowLimit">,
  fetchImpl: typeof fetch = fetch
): Promise<AiRow[]> {
  const accessToken = await getAccessToken(userId);
  const url = `${GSC_API_BASE}/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`;
  const all: AiRow[] = [];

  for (let startRow = 0; ; startRow += AI_ROW_LIMIT) {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(buildGenerativeAiRequest({ ...input, startRow, rowLimit: AI_ROW_LIMIT })),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      const what = response.status === 429 ? "Search Console quota exhausted" : "Failed to fetch generative AI analytics";
      throw new GscApiError(
        response.status,
        `${what} (${input.searchType}): ${response.status} ${response.statusText}${body ? `: ${body.slice(0, 300)}` : ""}`
      );
    }

    const data: unknown = await response.json();
    const rawCount = Array.isArray((data as { rows?: unknown })?.rows) ? (data as { rows: unknown[] }).rows.length : 0;
    all.push(...parseGenerativeAiRows(data, input.dimensions));
    if (rawCount < AI_ROW_LIMIT) break;
  }

  return all;
}

import { describe, expect, it, vi } from "vitest";

// The Search Console client at the HTTP boundary: a fake fetch stands in for
// Google, nothing leaves the process.

vi.mock("./google-auth", () => ({ getAccessToken: vi.fn(async () => "test-token") }));

import {
  fetchDailyTotals,
  fetchKeywordDay,
  fetchPageDay,
  GSC_DAILY_ROW_CAP,
  GSC_ROW_LIMIT,
  gscCall,
  type GscCall,
} from "./gsc-client";
import { GscApiError } from "./gsc-ai-client";

type Body = { startDate: string; endDate: string; dimensions: string[]; rowLimit: number; startRow: number; dataState?: string };

/** A fake searchanalytics.query: `total` page rows for the day, served page by page, the way Google pages. */
function fakeDetail(total: number, opts: { failAtStartRow?: number } = {}) {
  const bodies: Body[] = [];
  const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as Body;
    bodies.push(body);
    if (opts.failAtStartRow !== undefined && body.startRow === opts.failAtStartRow) {
      return new Response("backend error", { status: 500, statusText: "Internal Server Error" });
    }
    // Google never serves rows past its daily cap.
    const served = Math.min(total, GSC_DAILY_ROW_CAP);
    const count = Math.max(0, Math.min(body.rowLimit, served - body.startRow));
    const rows = Array.from({ length: count }, (_, i) => ({
      keys: [`https://example.com/p${body.startRow + i}`, body.startDate],
      clicks: 1,
      impressions: 2,
      ctr: 0.5,
      position: 3,
    }));
    return Response.json(count ? { rows } : {});
  });
  const call: GscCall = { accessToken: "t", siteUrl: "sc-domain:example.com", fetchImpl: fetchImpl as typeof fetch };
  return { call, bodies, fetchImpl };
}

describe("page detail pagination, one day at a time", () => {
  it.each([
    [24_999, 1, false],
    [25_000, 2, false],
    [25_001, 2, false],
    [50_000, 2, true],
  ])("%i rows: %i requests, truncated %s", async (total, requests, truncated) => {
    const { call, bodies } = fakeDetail(total);
    const day = await fetchPageDay(call, "2026-12-01");

    expect(day.rows).toHaveLength(total);
    expect(day.requests).toBe(requests);
    expect(day.truncated).toBe(truncated);
    expect(bodies.map((b) => b.startRow)).toEqual(Array.from({ length: requests }, (_, i) => i * GSC_ROW_LIMIT));
    // One day per request, the API's row limit, page and date.
    for (const b of bodies) {
      expect(b).toMatchObject({ startDate: "2026-12-01", endDate: "2026-12-01", rowLimit: 25_000, dimensions: ["page", "date"] });
    }
    expect(new Set(day.rows.map((r) => r.page)).size).toBe(total);
  });

  it("stops at Google's daily cap even when more would come", async () => {
    const { call, bodies } = fakeDetail(80_000);
    const day = await fetchPageDay(call, "2026-12-01");
    expect(day.rows).toHaveLength(GSC_DAILY_ROW_CAP);
    expect(day.truncated).toBe(true);
    expect(bodies).toHaveLength(2);
  });

  it("fails the whole day when the second page fails, instead of returning the first page as the day", async () => {
    const { call } = fakeDetail(30_000, { failAtStartRow: 25_000 });
    const err = await fetchPageDay(call, "2026-12-01").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GscApiError);
    expect(err).toMatchObject({ status: 500 });
    expect((err as Error).message).toMatch(/500 Internal Server Error/);
  });

  it("an empty day is zero rows, not an error", async () => {
    const { call } = fakeDetail(0);
    expect(await fetchPageDay(call, "2026-12-01")).toEqual({ rows: [], truncated: false, requests: 1 });
  });
});

describe("keyword detail", () => {
  it("adds up the device, country and page slices per query and drops rows it cannot read", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({
        rows: [
          { keys: ["crm", "https://example.com/a", "2026-12-01", "MOBILE", "usa"], clicks: 2, impressions: 10, ctr: 0.2, position: 3 },
          { keys: ["crm", "https://example.com/b", "2026-12-01", "DESKTOP", "usa"], clicks: 1, impressions: 30, ctr: 0.03, position: 5 },
          { keys: ["broken", "https://example.com/a", "2026-12-01", "MOBILE", "usa"], clicks: "x", impressions: 1, ctr: 0, position: 1 },
          { keys: ["other day", "https://example.com/a", "2026-11-30", "MOBILE", "usa"], clicks: 1, impressions: 1, ctr: 1, position: 1 },
        ],
      })
    );
    const day = await fetchKeywordDay({ accessToken: "t", siteUrl: "sc-domain:example.com", fetchImpl: fetchImpl as typeof fetch }, "2026-12-01");
    expect(day.rejected).toBe(2);
    expect(day.rows).toEqual([
      expect.objectContaining({ query: "crm", clicks: 3, impressions: 40, page: "https://example.com/b", device: null, country: "usa", date: "2026-12-01" }),
    ]);
  });
});

describe("daily totals", () => {
  it("asks for the date dimension only, with dataState all, and reads firstIncompleteDate", async () => {
    let body: Body | undefined;
    const fetchImpl = vi.fn(async (_u: string | URL | Request, init?: RequestInit) => {
      body = JSON.parse(String(init?.body)) as Body;
      return Response.json({
        rows: [{ keys: ["2026-12-01"], clicks: 5, impressions: 50, ctr: 0.1, position: 7.5 }],
        metadata: { firstIncompleteDate: "2026-12-12" },
      });
    });
    const out = await fetchDailyTotals({ accessToken: "t", siteUrl: "sc-domain:example.com", fetchImpl: fetchImpl as typeof fetch }, "2026-06-13", "2026-12-13");
    expect(body).toMatchObject({ dimensions: ["date"], dataState: "all", startDate: "2026-06-13", endDate: "2026-12-13" });
    expect(out).toEqual({
      rows: [{ date: "2026-12-01", clicks: 5, impressions: 50, ctr: 0.1, position: 7.5 }],
      firstIncompleteDate: "2026-12-12",
    });
  });
});

describe("timeouts and the job's abort signal", () => {
  it("passes a signal on every request and stops when the job is stopped", async () => {
    const job = new AbortController();
    const seen: AbortSignal[] = [];
    const fetchImpl = vi.fn(
      (_u: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init!.signal!;
          seen.push(signal);
          signal.addEventListener("abort", () => reject(signal.reason));
        })
    );
    const call = await gscCall("user-1", "sc-domain:example.com", { signal: job.signal, fetchImpl: fetchImpl as typeof fetch });
    expect(call.accessToken).toBe("test-token");

    const pending = fetchPageDay(call, "2026-12-01");
    await vi.waitFor(() => expect(seen).toHaveLength(1));
    // Not the job's own signal: one combined with the request timeout.
    expect(seen[0]).not.toBe(job.signal);
    job.abort(new Error("job stopped"));
    await expect(pending).rejects.toThrow("job stopped");
  });
});

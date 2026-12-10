import { describe, expect, it, vi } from "vitest";

vi.mock("./google-auth", () => ({ getAccessToken: vi.fn(async () => "token") }));

import {
  AI_ROW_LIMIT,
  buildGenerativeAiRequest,
  fetchGenerativeAiAnalytics,
  GscApiError,
  parseGenerativeAiRows,
} from "./gsc-ai-client";

const range = { startDate: "2026-05-18", endDate: "2026-12-07" };

describe("generative AI request", () => {
  it("sends scope generativeAi with the type, dates and dimensions", () => {
    expect(buildGenerativeAiRequest({ ...range, searchType: "web", dimensions: ["page", "date"] })).toEqual({
      startDate: "2026-05-18",
      endDate: "2026-12-07",
      type: "web",
      scope: "generativeAi",
      dimensions: ["page", "date"],
      rowLimit: AI_ROW_LIMIT,
      startRow: 0,
    });
  });

  it("pages with startRow and asks for Discover by its type", () => {
    const body = buildGenerativeAiRequest({ ...range, searchType: "discover", dimensions: ["date"], startRow: 50_000 });
    expect(body).toMatchObject({ type: "discover", scope: "generativeAi", dimensions: ["date"], startRow: 50_000 });
  });
});

describe("generative AI response", () => {
  it("reads an empty response as zero rows", () => {
    expect(parseGenerativeAiRows({ responseAggregationType: "byPage" }, ["page", "date"])).toEqual([]);
    expect(parseGenerativeAiRows({ rows: [] }, ["page", "date"])).toEqual([]);
    expect(parseGenerativeAiRows(null, ["date"])).toEqual([]);
  });

  it("maps page and date keys, and property totals without a page", () => {
    const pages = parseGenerativeAiRows(
      { rows: [{ keys: ["https://a.example/x", "2026-11-03"], clicks: 2, impressions: 40, ctr: 0.05 }] },
      ["page", "date"]
    );
    expect(pages).toEqual([{ page: "https://a.example/x", date: "2026-11-03", clicks: 2, impressions: 40 }]);

    const days = parseGenerativeAiRows({ rows: [{ keys: ["2026-11-03"], clicks: 3, impressions: 70 }] }, ["date"]);
    expect(days).toEqual([{ page: null, date: "2026-11-03", clicks: 3, impressions: 70 }]);
  });

  it("drops malformed rows and reads a missing metric as 0", () => {
    const rows = parseGenerativeAiRows(
      { rows: [{ keys: ["https://a.example/x"] }, { keys: ["", "2026-11-03"] }, { keys: ["https://a.example/y", "2026-11-04"] }] },
      ["page", "date"]
    );
    expect(rows).toEqual([{ page: "https://a.example/y", date: "2026-11-04", clicks: 0, impressions: 0 }]);
  });
});

describe("fetching generative AI rows", () => {
  const row = (i: number) => ({ keys: [`https://a.example/${i}`, "2026-11-03"], clicks: 1, impressions: 2 });
  const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

  it("keeps asking with a higher startRow until a page comes back short", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(ok({ rows: Array.from({ length: AI_ROW_LIMIT }, (_, i) => row(i)) }))
      .mockResolvedValueOnce(ok({ rows: [row(AI_ROW_LIMIT)] }));

    const rows = await fetchGenerativeAiAnalytics(
      "user-1",
      "sc-domain:a.example",
      { ...range, searchType: "web", dimensions: ["page", "date"] },
      fetchMock
    );

    expect(rows).toHaveLength(AI_ROW_LIMIT + 1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://www.googleapis.com/webmasters/v3/sites/sc-domain%3Aa.example/searchAnalytics/query");
    expect(JSON.parse(init!.body as string)).toMatchObject({ scope: "generativeAi", startRow: 0 });
    expect(JSON.parse(fetchMock.mock.calls[1][1]!.body as string)).toMatchObject({ startRow: AI_ROW_LIMIT });
  });

  it("stops after one request when Google sends no rows", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(ok({}));
    const rows = await fetchGenerativeAiAnalytics("user-1", "sc-domain:a.example", { ...range, searchType: "discover", dimensions: ["date"] }, fetchMock);
    expect(rows).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("throws a GscApiError with the status, quota included", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response("rate", { status: 429, statusText: "Too Many Requests" }));
    const err = await fetchGenerativeAiAnalytics("user-1", "sc-domain:a.example", { ...range, searchType: "web", dimensions: ["date"] }, fetchMock).catch((e) => e);
    expect(err).toBeInstanceOf(GscApiError);
    expect(err.status).toBe(429);
    expect(err.message).toContain("quota");
  });
});

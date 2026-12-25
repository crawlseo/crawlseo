import { describe, expect, it } from "vitest";
import { formatCrawlIssues, formatIndexStatus, formatSiteOverview, formatUrlInspection } from "./formatters";

const crawl = {
  id: "c1",
  status: "COMPLETED",
  startedAt: "2026-10-25T10:00:00.000Z",
  finishedAt: "2026-10-25T10:05:00.000Z",
  pagesFound: 12,
  issuesFound: 0,
  healthScore: 100,
  error: null,
};

describe("formatCrawlIssues noindex line (#105)", () => {
  it("says how many noindex pages were kept out of the score", () => {
    const out = formatCrawlIssues({ crawl, total: 0, bySeverity: {}, noindexPages: 3, issues: [] });
    expect(out).toContain("3 noindex pages crawled but not scored");
  });

  it("says nothing when there were none, or the instance predates the count", () => {
    expect(formatCrawlIssues({ crawl, total: 0, bySeverity: {}, noindexPages: 0, issues: [] })).not.toContain("noindex");
    expect(formatCrawlIssues({ crawl, total: 0, bySeverity: {}, issues: [] })).not.toContain("noindex");
  });
});

describe("formatCrawlIssues site-wide noindex warning (#106)", () => {
  const message = "9 of 10 pages are set to noindex, which tells search engines to leave them out. If you did not mean that, remove noindex from them.";

  it("prints the warning above the counts when the instance sends one", () => {
    const out = formatCrawlIssues({ crawl, total: 0, bySeverity: {}, noindexPages: 9, noindexWarning: { message }, issues: [] });
    expect(out).toContain(`WARNING: ${message}`);
    expect(out.indexOf("WARNING")).toBeLessThan(out.indexOf("9 noindex pages crawled"));
  });

  it("prints nothing for null or an instance without the field", () => {
    expect(formatCrawlIssues({ crawl, total: 0, bySeverity: {}, noindexPages: 1, noindexWarning: null, issues: [] })).not.toContain("WARNING");
    expect(formatCrawlIssues({ crawl, total: 0, bySeverity: {}, noindexPages: 1, issues: [] })).not.toContain("WARNING");
  });
});

describe("formatUrlInspection", () => {
  const indexed = {
    url: "https://example.com/post",
    inspectionResultLink: "https://search.google.com/search-console/inspect?id=1",
    verdict: "PASS",
    coverageState: "Submitted and indexed",
    robotsTxtState: "ALLOWED",
    indexingState: "INDEXING_ALLOWED",
    lastCrawlTime: "2026-11-01T08:30:12Z",
    pageFetchState: "SUCCESSFUL",
    crawledAs: "MOBILE",
    googleCanonical: "https://example.com/post",
    userCanonical: "https://example.com/post",
    sitemap: ["https://example.com/sitemap.xml"],
    referringUrls: ["https://example.com/", "https://example.com/a", "https://example.com/b", "https://example.com/c"],
  };

  it("shows verdict, last crawl in UTC, fetch and robots state, counts with the first few URLs and the link", () => {
    const out = formatUrlInspection(indexed);
    expect(out).toContain("Verdict: PASS  |  Coverage: Submitted and indexed");
    expect(out).toContain("Last crawl: 2026-11-01 08:30 UTC  |  Crawled as: MOBILE");
    expect(out).toContain("Page fetch: SUCCESSFUL  |  robots.txt: ALLOWED  |  Indexing: INDEXING_ALLOWED");
    expect(out).toContain("Sitemaps (1): https://example.com/sitemap.xml");
    expect(out).toContain("Referring URLs (4): https://example.com/, https://example.com/a, https://example.com/b, ...");
    expect(out).not.toContain("example.com/c");
    expect(out).toContain("Search Console: https://search.google.com/search-console/inspect?id=1");
    expect(out).not.toContain("WARNING");
  });

  it("flags a canonical mismatch", () => {
    const out = formatUrlInspection({ ...indexed, googleCanonical: "https://example.com/other" });
    expect(out).toContain("WARNING: Google chose a different canonical");
  });

  it("reads a never-crawled URL without inventing values", () => {
    const out = formatUrlInspection({
      ...indexed,
      inspectionResultLink: null,
      verdict: "NEUTRAL",
      coverageState: "URL is unknown to Google",
      lastCrawlTime: null,
      crawledAs: null,
      googleCanonical: null,
      userCanonical: null,
      sitemap: [],
      referringUrls: [],
    });
    expect(out).toContain("Last crawl: never  |  Crawled as: -");
    expect(out).toContain("Sitemaps: none");
    expect(out).not.toContain("WARNING");
    expect(out).not.toContain("Search Console:");
  });
});

describe("formatIndexStatus", () => {
  const row = {
    url: "https://example.com/post",
    verdict: "PASS",
    coverageState: "Submitted and indexed",
    lastCrawlTime: "2026-11-01T08:30:12Z",
    googleCanonical: "https://example.com/post",
    userCanonical: "https://example.com/post",
    inspectedAt: "2026-11-03T04:00:00.000Z",
    stateSince: "2026-10-01T04:00:00.000Z",
  };
  const status = { counts: { indexed: 1, notIndexed: 1, unknown: 1 }, lastInspectedAt: row.inspectedAt, rows: [row], changes: [] };

  it("says it reads stored results, with the counts and a row per page", () => {
    const out = formatIndexStatus(status);
    expect(out).toContain("as stored by the scheduled check (last inspection 2026-11-03 04:00 UTC). inspect_url is the live check.");
    expect(out).toContain("Indexed: 1  |  Not indexed: 1  |  Unknown: 1");
    expect(out).toMatch(/example\.com\/post\s+\| indexed\s+\| Submitted and indexed\s+\| 2026-11-01\s+\| -\s+\| 2026-10-01/);
    expect(out).not.toContain("Recent changes");
  });

  it("flags a canonical Google chose differently, reads no verdict as unknown and a page Google never crawled as never", () => {
    const out = formatIndexStatus({
      ...status,
      rows: [
        { ...row, verdict: "NEUTRAL", coverageState: "Duplicate without user-selected canonical", googleCanonical: "https://example.com/other" },
        { ...row, url: "https://example.com/odd", verdict: null, coverageState: null, lastCrawlTime: null, googleCanonical: null, userCanonical: null },
      ],
    });
    expect(out).toMatch(/not indexed\s+\| Duplicate without user-selected canonical\s+\| 2026-11-01\s+\| differs/);
    expect(out).toMatch(/odd\s+\| unknown\s+\| -\s+\| never/);
  });

  it("lists the changes, a first unknown state included", () => {
    const out = formatIndexStatus({
      ...status,
      changes: [
        { url: row.url, fromVerdict: "PASS", fromCoverageState: "Submitted and indexed", toVerdict: "NEUTRAL", toCoverageState: "Crawled - currently not indexed", observedAt: "2026-11-02T04:00:00.000Z" },
        { url: "https://example.com/odd", fromVerdict: null, fromCoverageState: null, toVerdict: "PASS", toCoverageState: "Submitted and indexed", observedAt: "2026-10-30T04:00:00.000Z" },
      ],
    });
    expect(out).toContain("Recent changes (2):");
    expect(out).toContain("2026-11-02  https://example.com/post  indexed (Submitted and indexed) -> not indexed (Crawled - currently not indexed)");
    expect(out).toContain("2026-10-30  https://example.com/odd  unknown -> indexed (Submitted and indexed)");
  });

  it("explains an empty store, and an empty state filter", () => {
    expect(formatIndexStatus({ counts: { indexed: 0, notIndexed: 0, unknown: 0 }, lastInspectedAt: null, rows: [], changes: [] })).toMatch(/^No index status stored for this site yet/);
    expect(formatIndexStatus({ ...status, rows: [] })).toContain("No URLs in this state.");
  });
});

describe("formatSiteOverview comparison", () => {
  const metrics = {
    current: { clicks: 1200, impressions: 40_000, avgPosition: 8.2, avgCtr: 0.03, uniqueKeywords: 10 },
    deltas: { clicks: 0, impressions: 0, avgPosition: 0, avgCtr: 0 },
  };
  const site = { id: "s1", domain: "a.example" };

  it("says there is no previous period instead of 0% after a first sync", () => {
    const out = formatSiteOverview({ ...site, metrics: { ...metrics, comparison: "no-previous" } });
    expect(out).toContain("Clicks:      1,200 (no previous period yet)");
    expect(out).not.toContain("(0%)");
  });

  it("says new traffic when the period before was a verified zero", () => {
    expect(formatSiteOverview({ ...site, metrics: { ...metrics, comparison: "new-traffic" } })).toContain("(new traffic)");
  });

  it("keeps the deltas of a server that sends no comparison", () => {
    const out = formatSiteOverview({ ...site, metrics: { ...metrics, deltas: { clicks: 12.5, impressions: 0, avgPosition: 1, avgCtr: 0 } } });
    expect(out).toContain("Clicks:      1,200 (+12.5%)");
  });

  it("marks summed page totals as partial", () => {
    expect(formatSiteOverview({ ...site, metrics: { ...metrics, comparison: "delta", partial: true } })).toContain("Partial data");
  });
});

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BacklinksResult, backlinksSummary, backlinksView } from "./backlinks-client";

const OUTBOUND = [{ sourceUrl: "https://a.example/blog", targetUrl: "https://other.example/", anchorText: "Other" }];
const overview = { totalBacklinks: 0, referringDomains: 0, dofollow: 0, nofollow: 0 };

describe("backlinksView", () => {
  it("tells the three outcomes apart", () => {
    expect(backlinksView(200, { source: "none", overview: null, backlinks: [], crawled: true, outboundLinks: OUTBOUND })).toEqual({
      kind: "not-connected",
      crawled: true,
      outboundLinks: OUTBOUND,
    });
    expect(backlinksView(502, { error: "The backlink provider did not answer.", crawled: true, outboundLinks: OUTBOUND })).toEqual({
      kind: "failed",
      message: "The backlink provider did not answer.",
      crawled: true,
      outboundLinks: OUTBOUND,
    });
    expect(backlinksView(200, { source: "dataforseo", overview, backlinks: [], crawled: false, outboundLinks: [] })).toEqual({
      kind: "loaded",
      overview,
      backlinks: [],
      crawled: false,
      outboundLinks: [],
    });
  });

  it("treats a non-2xx answer as a failure whatever its body says", () => {
    expect(backlinksView(500, { source: "dataforseo", overview, backlinks: [] }).kind).toBe("failed");
    expect(backlinksView(401, { error: "Unauthorized" })).toEqual(expect.objectContaining({ kind: "failed", message: "Unauthorized" }));
    expect(backlinksView(504, null)).toEqual(expect.objectContaining({ kind: "failed", message: "The request failed (HTTP 504)." }));
  });
});

describe("BacklinksResult", () => {
  it("labels the crawl's links as outbound links from your pages, never as backlinks", () => {
    const html = renderToStaticMarkup(
      <BacklinksResult view={{ kind: "not-connected", crawled: true, outboundLinks: OUTBOUND }} />
    );
    expect(html).toContain("Outbound links from your pages");
    expect(html).toContain("These are not backlinks.");
    expect(html).toContain("No backlink provider connected");
    expect(html).not.toContain("No backlinks found");
    expect(html).not.toContain("Referring Domain");
    expect(html).toContain("https://other.example/");
  });

  it("shows a failure as an alert, not as an empty list", () => {
    const html = renderToStaticMarkup(
      <BacklinksResult view={{ kind: "failed", message: "The backlink provider did not answer.", crawled: false, outboundLinks: [] }} />
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain("Backlinks could not be loaded.");
    expect(html).not.toContain("No backlinks found");
  });

  it("shows a verified empty list as no backlinks found", () => {
    const html = renderToStaticMarkup(
      <BacklinksResult view={{ kind: "loaded", overview, backlinks: [], crawled: true, outboundLinks: [] }} />
    );
    expect(html).toContain("No backlinks found");
    expect(html).toContain("DataForSEO has no backlinks for this domain.");
    expect(html).toContain("The latest crawl found no links to other sites.");
  });

  it("announces a short summary, not the tables", () => {
    expect(backlinksSummary({ kind: "loaded", overview, backlinks: [], crawled: true, outboundLinks: [] })).toBe("No backlinks found.");
    expect(backlinksSummary({ kind: "failed", message: "x", crawled: true, outboundLinks: [] })).toBeNull();
  });
});

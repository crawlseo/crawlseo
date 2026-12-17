import { describe, expect, it } from "vitest";
import { matchesTagFilter, pageTags, summarizeTags, type TagRow } from "./tag-summary";

const sd = (over: object = {}) => ({ blocks: 1, errors: [], incomplete: [], ...over });
const st = (over: object = {}) => ({
  ogTitle: "T",
  ogDescription: "D",
  ogImage: "https://q.example/og.png",
  twitterCard: "summary",
  ogImageCheck: { status: 200 },
  ...over,
});

function row(url: string, over: Partial<TagRow> = {}): TagRow {
  return { url, statusCode: 200, indexable: true, schemaTypes: ["WebPage"], structuredData: sd(), socialTags: st(), ...over };
}

const ROWS: TagRow[] = [
  row("https://q.example/", { schemaTypes: ["Organization", "WebSite"] }),
  row("https://q.example/a", { schemaTypes: [], structuredData: sd({ blocks: 0 }), socialTags: st({ ogImage: null, twitterCard: null, ogImageCheck: null }) }),
  row("https://q.example/b", { schemaTypes: ["Product"], structuredData: sd({ incomplete: [{ type: "Product", missing: ["name"] }] }), socialTags: st({ ogImageCheck: { status: 404 } }) }),
  row("https://q.example/c", { socialTags: st({ ogImage: "/og.png", ogImageCheck: null }) }),
  row("https://q.example/d", { socialTags: st({ ogImageCheck: { skipped: "robots.txt" }, ogDescription: null }) }),
  row("https://q.example/e", { schemaTypes: [], structuredData: sd({ errors: [{ block: 1, message: "bad" }] }) }),
  // Not counted: noindex, broken, redirect.
  row("https://q.example/noindex", { indexable: false, schemaTypes: [], socialTags: st({ ogImage: null }) }),
  row("https://q.example/gone", { statusCode: 404, schemaTypes: [] }),
];

describe("summarizeTags", () => {
  it("counts the fetched, indexable pages only", () => {
    expect(summarizeTags(ROWS)).toEqual({
      checked: true,
      pages: 6,
      structuredData: {
        withSchema: 4,
        withoutSchema: 2,
        invalidJsonLd: 1,
        incompleteSchema: 1,
        byType: [
          { type: "WebPage", pages: 2 },
          { type: "Organization", pages: 1 },
          { type: "Product", pages: 1 },
          { type: "WebSite", pages: 1 },
        ],
        homeHasIdentity: true,
      },
      social: {
        missingOg: 2,
        missingOgTitle: 0,
        missingOgDescription: 1,
        missingOgImage: 1,
        brokenOgImage: 2,
        ogImageNotChecked: 1,
        missingTwitterCard: 1,
      },
    });
  });

  it("says when a crawl was not read for tags, and when the home page was not counted", () => {
    const old = summarizeTags([row("https://q.example/", { schemaTypes: [], structuredData: null, socialTags: null })]);
    expect(old.checked).toBe(false);
    expect(old.pages).toBe(0);
    expect(summarizeTags([row("https://q.example/a")]).structuredData.homeHasIdentity).toBeNull();
    expect(summarizeTags([row("https://q.example/", { schemaTypes: ["WebPage"] })]).structuredData.homeHasIdentity).toBe(false);
  });
});

describe("pageTags", () => {
  it("says what is wrong with og:image", () => {
    const by = Object.fromEntries(ROWS.map((r) => [new URL(r.url).pathname, pageTags(r)]));
    expect(by["/"]).toMatchObject({ ogImageState: "ok", ogImageNote: "OK (200)" });
    expect(by["/a"]).toMatchObject({ ogImageState: "missing", ogImageNote: null, missingOg: ["og:image"] });
    expect(by["/b"]).toMatchObject({ ogImageState: "broken", ogImageNote: "returns HTTP 404" });
    expect(by["/c"]).toMatchObject({ ogImageState: "broken", ogImageNote: "not an absolute URL" });
    expect(by["/d"]).toMatchObject({ ogImageState: "not_checked", ogImageNote: "not checked: robots.txt does not allow it" });
  });
});

describe("matchesTagFilter", () => {
  const paths = (filter: Parameters<typeof matchesTagFilter>[1]) =>
    ROWS.map(pageTags)
      .filter((t) => matchesTagFilter(t, filter))
      .map((t) => new URL(t.url).pathname);

  it("keeps the counted pages with each problem", () => {
    expect(paths(undefined)).toHaveLength(ROWS.length);
    expect(paths("no_schema")).toEqual(["/a", "/e"]);
    expect(paths("invalid_schema")).toEqual(["/b", "/e"]);
    expect(paths("missing_og")).toEqual(["/a", "/d"]);
    expect(paths("missing_og_image")).toEqual(["/a"]);
    expect(paths("broken_og_image")).toEqual(["/b", "/c"]);
    expect(paths("missing_twitter_card")).toEqual(["/a"]);
  });
});

import type { PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// Structured data and social tags in a real crawl: stored per page, issues
// written, og:image requested once per distinct URL through robots.txt, and
// the summary the crawl page and /api/v1 read. Real Prisma client on PGlite;
// DNS and fetch are stubbed.

const holder = vi.hoisted(() => ({ db: null as PrismaClient | null }));
const { lookup } = vi.hoisted(() => ({ lookup: vi.fn(async () => [{ address: "93.184.216.34", family: 4 }]) }));

vi.mock("dns/promises", () => ({ lookup, default: { lookup } }));
vi.mock("@/lib/db", async () => {
  const { lazyDb } = await import("@/lib/testing/pglite");
  return { db: lazyDb(holder) };
});

import { createTestDb, type TestDb } from "@/lib/testing/pglite";
import { computeHealthScore, runSiteCrawl } from "./engine";
import { getVisibleIssues } from "./issue-filter";
import { getCrawlTags } from "./tag-summary";

let t: TestDb;
let db: PrismaClient;

beforeAll(async () => {
  t = await createTestDb();
  db = holder.db = t.db;
  await db.user.create({ data: { id: "u1", email: "demo@quilltab.app" } });
  await db.site.create({ data: { id: "s1", userId: "u1", domain: "quilltab.app" } });
}, 120_000);

afterAll(async () => {
  await t?.close();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const BASE =
  '<meta name="description" content="A description of this page that is long enough to count as one.">' +
  '<meta property="og:title" content="Quilltab"><meta property="og:description" content="Invoicing">';

function html(head: string, body: string) {
  return new Response(`<html><head>${BASE}${head}</head><body><h1>Page</h1>${body}</body></html>`, {
    status: 200,
    headers: { "content-type": "text/html" },
  });
}

const og = (src: string) => `<meta property="og:image" content="${src}">`;
const twitter = '<meta name="twitter:card" content="summary_large_image">';
const links = '<a href="/">home</a><a href="/a">a</a><a href="/b">b</a><a href="/c">c</a><a href="/hidden">h</a>';

/** The site, and every request the crawler made. */
function stubSite() {
  const requests: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      const url = new URL(String(input));
      requests.push(url.toString());
      if (url.hostname === "cdn.quilltab.app") {
        if (url.pathname === "/robots.txt") return new Response("User-agent: *\nDisallow: /private/\n", { status: 200 });
        if (url.pathname === "/og.png") return new Response("png", { status: 200, headers: { "content-type": "image/png" } });
        if (url.pathname === "/moved.png") return new Response(null, { status: 301, headers: { location: "/gone.png" } });
        return new Response("not found", { status: 404 });
      }
      switch (url.pathname) {
        case "/robots.txt":
          return new Response("User-agent: *\nAllow: /\n", { status: 200 });
        case "/":
          return html(
            '<title>Home of Quilltab, invoicing</title><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization","name":"Quilltab","url":"https://quilltab.app"},{"@type":"WebSite"}]}</script>' +
              og("https://cdn.quilltab.app/og.png") +
              twitter,
            links
          );
        case "/a":
          // Same image as the home page: requested once. Invalid JSON-LD.
          return html(
            '<title>Page A of the Quilltab site</title><script type="application/ld+json">{"@type": "Article",}</script>' + og("https://cdn.quilltab.app/og.png"),
            links
          );
        case "/b":
          // An image that redirects to a 404; a Product without offers.
          return html(
            '<title>Page B of the Quilltab site</title><script type="application/ld+json">{"@type":"Product","name":"Pro"}</script>' +
              og("https://cdn.quilltab.app/moved.png") +
              twitter,
            links
          );
        case "/c":
          // An image robots.txt keeps the crawler from, and a relative one would be an issue.
          return html("<title>Page C of the Quilltab site</title>" + og("https://cdn.quilltab.app/private/og.png") + twitter, links);
        case "/hidden":
          return html(
            '<title>Hidden page of the Quilltab site</title><meta name="robots" content="noindex"><script type="application/ld+json">{bad</script>' +
              og("https://cdn.quilltab.app/hidden.png"),
            links
          );
        default:
          return new Response("not found", { status: 404 });
      }
    })
  );
  return requests;
}

describe("crawl with structured data and social tags", () => {
  it("stores tags per page, writes the issues, and requests each og:image once through robots.txt", async () => {
    const requests = stubSite();
    const result = await runSiteCrawl("s1", "quilltab.app", 50);

    // og:image: one request per distinct URL of a counted page; none for the
    // noindex page's image, none for the one robots.txt disallows.
    const imageRequests = requests.filter((u) => u.startsWith("https://cdn.quilltab.app/") && !u.endsWith("/robots.txt"));
    expect(imageRequests.sort()).toEqual([
      "https://cdn.quilltab.app/gone.png",
      "https://cdn.quilltab.app/moved.png",
      "https://cdn.quilltab.app/og.png",
    ]);

    const { issues } = await getVisibleIssues(db, result.crawlId, 500);
    const tagIssues = issues
      .filter((i) => /JSON_LD|SCHEMA|OG_|TWITTER/.test(i.type) && i.type !== "MISSING_SCHEMA")
      .map((i) => [new URL(i.url).pathname, i.type, i.severity])
      .sort((x, y) => (x.join() < y.join() ? -1 : 1));
    expect(tagIssues).toEqual([
      ["/a", "INVALID_JSON_LD", "WARNING"],
      ["/a", "MISSING_TWITTER_CARD", "INFO"],
      ["/b", "INCOMPLETE_SCHEMA", "WARNING"],
      ["/b", "INVALID_OG_IMAGE", "INFO"],
    ]);
    const broken = issues.find((i) => i.type === "INVALID_OG_IMAGE")!;
    expect(broken.message).toBe("og:image returns HTTP 404: https://cdn.quilltab.app/moved.png");

    // Stored per page, the noindex page included.
    const pages = await db.auditPage.findMany({
      where: { crawlId: result.crawlId },
      orderBy: { url: "asc" },
      select: { url: true, schemaTypes: true, structuredData: true, socialTags: true },
    });
    const byPath = Object.fromEntries(pages.map((p) => [new URL(p.url).pathname, p]));
    expect(byPath["/"].schemaTypes).toEqual(["Organization", "WebSite"]);
    expect(byPath["/"].socialTags).toMatchObject({ ogImage: "https://cdn.quilltab.app/og.png", twitterCard: "summary_large_image", ogImageCheck: { status: 200 } });
    expect(byPath["/b"].socialTags).toMatchObject({ ogImageCheck: { status: 404 } });
    expect(byPath["/c"].socialTags).toMatchObject({ ogImageCheck: { skipped: "robots.txt" } });
    expect(byPath["/hidden"].structuredData).toMatchObject({ blocks: 1, errors: [{ block: 1 }] });
    expect(byPath["/hidden"].socialTags).toMatchObject({ ogImage: "https://cdn.quilltab.app/hidden.png", ogImageCheck: null });

    // The summary counts the four indexable pages, not the noindex one. /a
    // has only a block that does not parse: no usable schema.
    const { summary, pages: tagged } = await getCrawlTags(db, result.crawlId);
    expect(summary).toMatchObject({
      checked: true,
      pages: 4,
      structuredData: { withSchema: 2, withoutSchema: 2, invalidJsonLd: 1, incompleteSchema: 1, homeHasIdentity: true },
      social: { missingOg: 0, brokenOgImage: 1, ogImageNotChecked: 1, missingTwitterCard: 1 },
    });
    expect(summary.structuredData.byType).toEqual([
      { type: "Organization", pages: 1 },
      { type: "Product", pages: 1 },
      { type: "WebSite", pages: 1 },
    ]);
    expect(tagged.find((p) => p.url.endsWith("/hidden"))).toMatchObject({ counted: false, checked: true });
  });

  it("social tag issues leave the health score as it was", async () => {
    stubSite();
    const withTags = await runSiteCrawl("s1", "quilltab.app", 50);
    const { issues } = await getVisibleIssues(db, withTags.crawlId, 500);
    const scored = issues
      .filter((i) => !["MISSING_OG_TAGS", "INVALID_OG_IMAGE", "MISSING_TWITTER_CARD"].includes(i.type))
      .map(({ url, type, severity, message }) => ({ url, type, severity, message }));
    const pages = ["/", "/a", "/b", "/c"].map((path) => ({ url: `https://quilltab.app${path}`, indexable: true, statusCode: 200 }));
    expect(scored.length).toBeLessThan(issues.length);
    expect(withTags.healthScore).toBe(computeHealthScore(scored, pages));
  });
});

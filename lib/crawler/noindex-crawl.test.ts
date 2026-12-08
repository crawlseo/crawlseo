import type { PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// #105: a noindex page is crawled and its links followed, but its issues do
// not count: not in the health score, not in the issues, not in the content
// average. Real Prisma client on PGlite; DNS and fetch are stubbed.

const holder = vi.hoisted(() => ({ db: null as PrismaClient | null }));
const { lookup } = vi.hoisted(() => ({ lookup: vi.fn(async () => [{ address: "93.184.216.34", family: 4 }]) }));

vi.mock("dns/promises", () => ({ lookup, default: { lookup } }));
vi.mock("@/lib/db", async () => {
  const { lazyDb } = await import("@/lib/testing/pglite");
  return { db: lazyDb(holder) };
});

import { createTestDb, type TestDb } from "@/lib/testing/pglite";
import { runSiteCrawl } from "./engine";
import { getVisibleIssues } from "./issue-filter";
import { getCrawlPageStats } from "./page-stats";
import { crawlIssues } from "@/lib/api-v1/handlers";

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

const GOOD_HEAD =
  '<title>A well formed page title</title><meta name="description" content="A description of this page that is long enough to count as one.">' +
  '<link rel="canonical" href="https://quilltab.app/"><script type="application/ld+json">{}</script>';

function page(head: string, body: string, headers: Record<string, string> = {}) {
  return new Response(`<html><head>${head}</head><body>${body}</body></html>`, {
    status: 200,
    headers: { "content-type": "text/html", ...headers },
  });
}

/**
 * A site whose home page links to /good and, when `withNoindex`, to two
 * noindex pages full of defects: no title, description, H1, canonical or
 * schema, an image without alt, a duplicate of each other, and a link on.
 */
function stubSite(withNoindex: boolean) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      const { pathname } = new URL(String(input));
      const bare = '<img src="/x.png"><a href="/good">good</a>';
      switch (pathname) {
        case "/":
          return page(
            GOOD_HEAD.replace("A well formed", "Home, a well formed"),
            `<h1>Home</h1><a href="/good">good</a>${withNoindex ? '<a href="/meta">m</a><a href="/header">h</a>' : ""}`
          );
        case "/good":
          return page(GOOD_HEAD, '<h1>Good</h1><a href="/">home</a>');
        case "/meta":
          return page('<meta name="robots" content="noindex, follow">', bare);
        case "/header":
          return page("", bare, { "x-robots-tag": "googlebot: noindex" });
        default:
          return new Response("not found", { status: 404 });
      }
    })
  );
}

describe("crawl with noindex pages", () => {
  it("keeps them out of the health score, the issues and the content average, and lists them", async () => {
    stubSite(false);
    const without = await runSiteCrawl("s1", "quilltab.app", 50);
    stubSite(true);
    const withNoindex = await runSiteCrawl("s1", "quilltab.app", 50);

    // Crawled: two more pages, both stored.
    expect(withNoindex.pagesFound).toBe(without.pagesFound + 2);
    expect(withNoindex.noindexPages).toBe(2);
    expect(without.noindexPages).toBe(0);

    // Not scored: the health score, the issues and the content average are
    // those of the site without them.
    expect(withNoindex.healthScore).toBe(without.healthScore);
    expect(withNoindex.issuesFound).toBe(without.issuesFound);
    expect(withNoindex.avgContentScore).toBe(without.avgContentScore);
    const issues = await getVisibleIssues(db, withNoindex.crawlId);
    expect(issues.issues.filter((i) => /\/(meta|header)$/.test(i.url))).toEqual([]);
    expect(issues.bySeverity).toEqual((await getVisibleIssues(db, without.crawlId)).bySeverity);
    const internal = await db.crawlIssue.findMany({
      where: { crawlId: withNoindex.crawlId, url: { in: ["https://quilltab.app/meta", "https://quilltab.app/header"] } },
    });
    expect(internal).toEqual([]);

    // Listed: stored with where the noindex came from, and counted.
    const rows = await db.auditPage.findMany({
      where: { crawlId: withNoindex.crawlId, indexable: false },
      select: { url: true, noindexSource: true, xRobotsTag: true },
      orderBy: { url: "asc" },
    });
    expect(rows).toEqual([
      { url: "https://quilltab.app/header", noindexSource: "x-robots-tag", xRobotsTag: "googlebot: noindex" },
      { url: "https://quilltab.app/meta", noindexSource: "meta", xRobotsTag: null },
    ]);
    const stats = await getCrawlPageStats(db, withNoindex.crawlId);
    expect(stats.noindex).toBe(2);
    expect(stats.pages).toBe(withNoindex.pagesFound);
    expect(stats.avgContentScore).toBe((await getCrawlPageStats(db, without.crawlId)).avgContentScore);

    // The read API says the same.
    const site = { id: "s1", domain: "quilltab.app", gscProperty: null };
    const api = await crawlIssues(site, withNoindex.crawlId, new URLSearchParams());
    expect(api.noindexPages).toBe(2);
    expect(api.crawl.healthScore).toBe(without.healthScore);
    expect(api.total).toBe(without.issuesFound);
  });
});

describe("sitemap URLs kept for the index status check", () => {
  function stubWithSitemap(sitemap: string | null) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL) => {
        const { pathname } = new URL(String(input));
        if (pathname === "/sitemap.xml" && sitemap) {
          return new Response(sitemap, { status: 200, headers: { "content-type": "application/xml" } });
        }
        if (pathname === "/" || pathname === "/blog") return page(GOOD_HEAD, "<h1>Page</h1>");
        return new Response("not found", { status: 404 });
      })
    );
  }

  it("a URL with a control character is left out", async () => {
    stubWithSitemap("<urlset><url><loc>https://quilltab.app/a\u0000b/</loc></url><url><loc>https://quilltab.app/ok/</loc></url></urlset>");
    const result = await runSiteCrawl("s1", "quilltab.app", 50);
    expect((await db.crawl.findUniqueOrThrow({ where: { id: result.crawlId } })).status).toBe("COMPLETED");
    expect((await db.siteSitemap.findUniqueOrThrow({ where: { siteId: "s1" } })).urls).toEqual(["https://quilltab.app/ok/"]);
  });

  it("a sitemap with a huge number of entries does not fail the crawl", async () => {
    const junk = "<url><loc>javascript:0</loc></url>".repeat(150_000);
    stubWithSitemap(`<urlset>${junk}<url><loc>https://quilltab.app/ok/</loc></url></urlset>`);
    const result = await runSiteCrawl("s1", "quilltab.app", 50);
    expect((await db.crawl.findUniqueOrThrow({ where: { id: result.crawlId } })).status).toBe("COMPLETED");
    expect((await db.siteSitemap.findUniqueOrThrow({ where: { siteId: "s1" } })).urls).toEqual(["https://quilltab.app/ok/"]);
  });

  it("a list that cannot be stored does not fail the crawl", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const upsert = vi.spyOn(db.siteSitemap, "upsert").mockRejectedValueOnce(new Error("refused") as never);
    stubWithSitemap("<urlset><url><loc>https://quilltab.app/new/</loc></url></urlset>");
    const result = await runSiteCrawl("s1", "quilltab.app", 50);
    expect(upsert).toHaveBeenCalled();
    expect((await db.crawl.findUniqueOrThrow({ where: { id: result.crawlId } })).status).toBe("COMPLETED");
    vi.restoreAllMocks();
  });

  it("decodes numeric and named entities in a loc, and ignores an image's loc", async () => {
    stubWithSitemap(
      '<urlset xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"><url><loc>https://quilltab.app/?a=1&#38;b=2</loc><image:image><image:loc>https://quilltab.app/x.png</image:loc></image:image></url><url><loc>https://quilltab.app/c/?d=1&amp;e=2</loc></url></urlset>'
    );
    await runSiteCrawl("s1", "quilltab.app", 50);
    expect((await db.siteSitemap.findUniqueOrThrow({ where: { siteId: "s1" } })).urls).toEqual(["https://quilltab.app/?a=1&b=2", "https://quilltab.app/c/?d=1&e=2"]);
  });

  it("keeps them as written, not as the crawler normalises them, and survives a crawl with no sitemap", async () => {
    stubWithSitemap(
      "<urlset><url><loc>https://quilltab.app/blog/</loc></url><url><loc> https://quilltab.app/a?x=1&amp;y=2 </loc></url><url><loc>https://quilltab.example/out</loc></url></urlset>"
    );
    await runSiteCrawl("s1", "quilltab.app", 50);
    const kept = ["https://quilltab.app/blog/", "https://quilltab.app/a?x=1&y=2"];
    expect((await db.siteSitemap.findUniqueOrThrow({ where: { siteId: "s1" } })).urls).toEqual(kept);

    stubWithSitemap(null);
    await runSiteCrawl("s1", "quilltab.app", 50);
    expect((await db.siteSitemap.findUniqueOrThrow({ where: { siteId: "s1" } })).urls).toEqual(kept);

    // A sitemap read and empty replaces the list: its pages are gone.
    stubWithSitemap("<urlset></urlset>");
    await runSiteCrawl("s1", "quilltab.app", 50);
    expect((await db.siteSitemap.findUniqueOrThrow({ where: { siteId: "s1" } })).urls).toEqual([]);
  });
});

import type { PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// A page that names another page in its canonical tag is a copy on purpose:
// no duplicate title or description, and not missing from the sitemap. Real
// Prisma client on PGlite; DNS and fetch are stubbed.

const holder = vi.hoisted(() => ({ db: null as PrismaClient | null }));
const { lookup } = vi.hoisted(() => ({ lookup: vi.fn(async () => [{ address: "93.184.216.34", family: 4 }]) }));

vi.mock("dns/promises", () => ({ lookup, default: { lookup } }));
vi.mock("@/lib/db", async () => {
  const { lazyDb } = await import("@/lib/testing/pglite");
  return { db: lazyDb(holder) };
});

import { createTestDb, type TestDb } from "@/lib/testing/pglite";
import { duplicatePages, runSiteCrawl } from "./engine";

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

const HOST = "https://quilltab.app";
type Page = { title: string; canonical: string };

/** A home page that links to `pages`, each with the same description per title; the sitemap lists `listed`. */
function stubSite(pages: Record<string, Page>, listed: string[]) {
  const all: Record<string, Page> = { "/": { title: "Quilltab, invoices for freelancers", canonical: "/" }, ...pages };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/sitemap.xml") {
        const locs = listed.map((p) => `<url><loc>${HOST}${p}</loc></url>`).join("");
        return new Response(`<urlset>${locs}</urlset>`, { status: 200, headers: { "content-type": "application/xml" } });
      }
      const page = all[url.pathname + url.search];
      if (!page) return new Response("not found", { status: 404 });
      const links = Object.keys(all).map((p) => `<a href="${p}">${p}</a>`).join("");
      return new Response(
        `<html><head><title>${page.title}</title><meta name="description" content="About: ${page.title}, long enough to count as one.">` +
          `<link rel="canonical" href="${HOST}${page.canonical}"><script type="application/ld+json">{}</script></head><body><h1>${page.title}</h1>${links}</body></html>`,
        { status: 200, headers: { "content-type": "text/html" } }
      );
    })
  );
}

const found = async (crawlId: string) =>
  (await db.crawlIssue.findMany({ where: { crawlId, type: { in: ["DUPLICATE_TITLE", "DUPLICATE_DESCRIPTION", "MISSING_SITEMAP"] } }, orderBy: [{ type: "asc" }, { url: "asc" }] })).map(
    (i) => `${i.type} ${i.url.slice(HOST.length)}`
  );

const BLOG = { title: "The Quilltab blog on getting paid", canonical: "/blog" };

describe("a copy that names its original", () => {
  it("is no duplicate, is not missing from the sitemap, and leaves the health score alone", async () => {
    stubSite({ "/blog": BLOG }, ["/", "/blog"]);
    const plain = await runSiteCrawl("s1", "quilltab.app", 50);
    stubSite({ "/blog": BLOG, "/blog?category=tax": BLOG, "/blog?category=news": BLOG }, ["/", "/blog"]);
    const filtered = await runSiteCrawl("s1", "quilltab.app", 50);
    expect(filtered.pagesFound).toBe(plain.pagesFound + 2);
    expect(await found(filtered.crawlId)).toEqual([]);
    expect(filtered.missingFromSitemap).toBe(0);
    expect(filtered.healthScore).toBe(plain.healthScore);
  });

  it("different originals with one title are still duplicates, each named once", async () => {
    stubSite(
      { "/blog": BLOG, "/blog?category=tax": BLOG, "/news": { ...BLOG, canonical: "/news" } },
      ["/", "/blog"]
    );
    const crawl = await runSiteCrawl("s1", "quilltab.app", 50);
    expect(await found(crawl.crawlId)).toEqual([
      "DUPLICATE_TITLE /blog",
      "DUPLICATE_TITLE /news",
      "DUPLICATE_DESCRIPTION /blog",
      "DUPLICATE_DESCRIPTION /news",
      "MISSING_SITEMAP /news",
    ]);
  });
});

describe("duplicatePages", () => {
  const p = (url: string, canonical: string | null = null) => ({ url, canonical });
  const urls = (...pages: ReturnType<typeof p>[]) => duplicatePages(pages).map((x) => x.url);

  it("counts originals, whichever order they come in", () => {
    expect(urls(p("/a"), p("/b"))).toEqual(["/a", "/b"]);
    expect(urls(p("/a?x", "/a"), p("/a", "/a"), p("/b"))).toEqual(["/a", "/b"]);
    expect(urls(p("/a?x", "/a"), p("/a"))).toEqual([]);
    expect(urls(p("/a"))).toEqual([]);
  });

  it("copies of a page that was not crawled are one page", () => {
    expect(urls(p("/a?x", "/a"), p("/a?y", "/a"))).toEqual([]);
  });

  it("a wrong canonical, to a page with another title, hides nothing", () => {
    expect(urls(p("/a", "/"), p("/b"))).toEqual(["/a", "/b"]);
  });
});

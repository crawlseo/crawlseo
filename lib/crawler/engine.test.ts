import { describe, it, expect } from "vitest";
import {
  matchManagedInfra,
  issuesFromPage,
  computeHealthScore,
  parseHtml,
  USER_AGENT,
  type PageSnapshot,
  type IssueInput,
} from "./engine";

/* ------------------------------------------------------------------ */
/*  Helper: build a minimal valid PageSnapshot, overriding fields      */
/* ------------------------------------------------------------------ */

function makePage(overrides: Partial<PageSnapshot> & { url: string }): PageSnapshot {
  return {
    statusCode: 200,
    redirectUrl: null,
    title: "Test Page",
    description: "A description",
    h1s: ["Hello"],
    canonical: "https://example.com/",
    robotsMeta: null,
    wordCount: 500,
    contentScore: 80,
    internalOutlinks: [],
    externalOutlinks: [],
    links: [],
    hasSchema: true,
    hreflangTags: [],
    imageCount: 0,
    imagesMissingAlt: 0,
    bytes: 10_000,
    loadMs: 200,
    contentHash: "abc123",
    indexable: true,
    noindexSource: null,
    xRobotsTag: null,
    // Complete structured data and social tags, so a test sees only the issue it sets up.
    structuredData: { blocks: 1, types: ["Organization", "WebSite"], errors: [], incomplete: [] },
    socialTags: {
      ogTitle: "Test Page",
      ogDescription: "A description",
      ogImage: "https://example.com/og.png",
      twitterCard: "summary_large_image",
    },
    ...overrides,
  };
}

/* ------------------------------------------------------------------ */
/*  matchManagedInfra                                                  */
/* ------------------------------------------------------------------ */

describe("USER_AGENT", () => {
  it("names the bot and points site owners to crawlseo.cloud", () => {
    expect(USER_AGENT).toBe("CrawlSEOBot/1.0 (+https://crawlseo.cloud/bot)");
  });
});

describe("matchManagedInfra", () => {
  it("matches /cdn-cgi/l/email-protection as Cloudflare", () => {
    const result = matchManagedInfra("https://example.com/cdn-cgi/l/email-protection");
    expect(result).not.toBeNull();
    expect(result!.provider).toBe("Cloudflare");
  });

  it("matches bare /cdn-cgi/ path as Cloudflare", () => {
    const result = matchManagedInfra("https://example.com/cdn-cgi/");
    expect(result).not.toBeNull();
    expect(result!.provider).toBe("Cloudflare");
  });

  it("does NOT match /blog/cdn-cgi-explained (substring, not prefix)", () => {
    expect(matchManagedInfra("https://example.com/blog/cdn-cgi-explained")).toBeNull();
  });

  it("does NOT match site root /", () => {
    expect(matchManagedInfra("https://example.com/")).toBeNull();
  });

  it("returns null for malformed / relative URLs without throwing", () => {
    expect(() => matchManagedInfra("not-a-url")).not.toThrow();
    expect(matchManagedInfra("not-a-url")).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/*  issuesFromPage — severity classification                           */
/* ------------------------------------------------------------------ */

describe("issuesFromPage", () => {
  const origin = "https://example.com";

  it("flags a normal 404 as CRITICAL BROKEN_LINK", () => {
    const page = makePage({ url: "https://example.com/missing", statusCode: 404 });
    const issues = issuesFromPage(page, origin);
    const broken = issues.find((i) => i.type === "BROKEN_LINK");
    expect(broken).toBeDefined();
    expect(broken!.severity).toBe("CRITICAL");
    expect(broken!.message).toContain("404");
  });

  it("flags a 500 on a normal URL as CRITICAL", () => {
    const page = makePage({ url: "https://example.com/error", statusCode: 500 });
    const issues = issuesFromPage(page, origin);
    const broken = issues.find((i) => i.type === "BROKEN_LINK");
    expect(broken).toBeDefined();
    expect(broken!.severity).toBe("CRITICAL");
  });

  it("downgrades /cdn-cgi/ 403 to INFO, not CRITICAL", () => {
    const page = makePage({
      url: "https://example.com/cdn-cgi/l/email-protection",
      statusCode: 403,
    });
    const issues = issuesFromPage(page, origin);
    const broken = issues.find((i) => i.type === "BROKEN_LINK");
    expect(broken).toBeDefined();
    expect(broken!.severity).toBe("INFO");
    expect(broken!.message).toContain("Cloudflare");
  });

  it("includes provider name in managed infra message", () => {
    const page = makePage({
      url: "https://example.com/cdn-cgi/trace",
      statusCode: 404,
    });
    const issues = issuesFromPage(page, origin);
    const broken = issues.find((i) => i.type === "BROKEN_LINK");
    expect(broken!.message).toContain("Cloudflare");
  });

  it("raises no BROKEN_LINK for 200 status", () => {
    const page = makePage({ url: "https://example.com/ok", statusCode: 200 });
    const issues = issuesFromPage(page, origin);
    expect(issues.find((i) => i.type === "BROKEN_LINK")).toBeUndefined();
  });

  it("returns early on error status — no further checks", () => {
    const page = makePage({
      url: "https://example.com/gone",
      statusCode: 410,
      title: null,
      description: null,
      h1s: [],
    });
    const issues = issuesFromPage(page, origin);
    expect(issues).toHaveLength(1);
    expect(issues[0].type).toBe("BROKEN_LINK");
  });

  it("flags missing title as CRITICAL", () => {
    const page = makePage({ url: "https://example.com/no-title", title: null });
    const issues = issuesFromPage(page, origin);
    const missing = issues.find((i) => i.type === "MISSING_TITLE");
    expect(missing).toBeDefined();
    expect(missing!.severity).toBe("CRITICAL");
  });

  it("flags missing meta description as WARNING", () => {
    const page = makePage({ url: "https://example.com/no-desc", description: null });
    const issues = issuesFromPage(page, origin);
    const missing = issues.find((i) => i.type === "MISSING_DESCRIPTION");
    expect(missing).toBeDefined();
    expect(missing!.severity).toBe("WARNING");
  });

  it("flags slow page (>3s) as WARNING", () => {
    const page = makePage({ url: "https://example.com/slow", loadMs: 5000 });
    const issues = issuesFromPage(page, origin);
    const slow = issues.find((i) => i.type === "SLOW_PAGE");
    expect(slow).toBeDefined();
    expect(slow!.severity).toBe("WARNING");
  });
});

/* ------------------------------------------------------------------ */
/*  computeHealthScore                                                 */
/* ------------------------------------------------------------------ */

const pagesOf = (n: number) => Array.from({ length: n }, (_, i) => ({ url: `https://x.com/${i}`, indexable: true, statusCode: 200 }));

function issue(severity: IssueInput["severity"], page = 0, type: IssueInput["type"] = "MISSING_ALT"): IssueInput {
  return { url: `https://x.com/${page}`, type, severity, message: "test" };
}

describe("computeHealthScore", () => {
  it("is 100 without issues and 0 without pages", () => {
    expect(computeHealthScore([], pagesOf(10))).toBe(100);
    expect(computeHealthScore([], [])).toBe(0);
  });

  it("a page is lost to a critical issue, loses 3/8 to a warning and 1/8 to an info", () => {
    expect(computeHealthScore([issue("CRITICAL")], pagesOf(10))).toBe(90);
    expect(computeHealthScore([issue("WARNING")], pagesOf(10))).toBe(96);
    expect(computeHealthScore([issue("INFO")], pagesOf(10))).toBe(98);
  });

  it("only the most severe issue of a page counts", () => {
    expect(computeHealthScore([issue("INFO"), issue("CRITICAL"), issue("WARNING"), issue("WARNING")], pagesOf(10))).toBe(90);
  });

  it("does not depend on the size of the site: the same share of pages is the same score", () => {
    const share = (n: number) => computeHealthScore(pagesOf(n).flatMap((_, i) => (i % 10 === 0 ? [issue("CRITICAL", i)] : i % 2 === 0 ? [issue("WARNING", i)] : [])), pagesOf(n));
    expect([share(20), share(200), share(2000)]).toEqual([75, 75, 75]);
  });

  it("is 0 only when every page is lost, and 100 only when nothing was found", () => {
    expect(computeHealthScore(pagesOf(20).map((_, i) => issue("CRITICAL", i)), pagesOf(20))).toBe(0);
    expect(computeHealthScore([issue("INFO")], pagesOf(2000))).toBe(99);
  });

  it("a URL that could not be fetched counts as a page", () => {
    expect(computeHealthScore([{ ...issue("CRITICAL", 0, "BROKEN_LINK"), url: "https://x.com/gone" }], pagesOf(9))).toBe(90);
  });

  it("a site-wide problem costs the same on a large site as on a small one", () => {
    const site = [issue("WARNING", 0, "MISSING_ROBOTS"), issue("WARNING", 0, "MISSING_SITEMAP"), issue("WARNING", 0, "MISSING_SITE_SCHEMA")];
    expect(computeHealthScore(site, pagesOf(5))).toBe(91);
    expect(computeHealthScore(site, pagesOf(2000))).toBe(91);
    // A crawled page the sitemap does not list is that page's.
    expect(computeHealthScore([issue("INFO", 0, "MISSING_SITEMAP")], pagesOf(10))).toBe(98);
  });

  it("leaves noindex pages out, and says nothing against a site that has no others", () => {
    const hidden = { url: "https://x.com/hidden", indexable: false, statusCode: 200 };
    expect(computeHealthScore([issue("CRITICAL")], [...pagesOf(10), hidden])).toBe(90);
    expect(computeHealthScore([], [hidden])).toBe(100);
  });
});

/* ------------------------------------------------------------------ */
/*  parseHtml — unquoted attribute values (HTML5 / minified output)    */
/* ------------------------------------------------------------------ */

describe("parseHtml with unquoted attribute values", () => {
  // Shape produced by an HTML minifier: it drops the quotes on
  // values without spaces (`name=description`) and keeps them where the value
  // has spaces (`content="..."`), so both styles appear in the SAME tag.
  const minified = [
    "<html><head><title>Example Site</title>",
    '<meta content="A description with spaces in it." name=description>',
    "<link href=https://example.com/ rel=canonical>",
    "<meta content=index,follow name=robots>",
    "<link href=https://example.com/en/ hreflang=en rel=alternate>",
    "</head><body><h1>Example Site</h1>",
    "<a href=/contact/>Contact</a>",
    "<a href=/pricing/ rel=nofollow>Pricing</a>",
    "<a href=#top>Top</a>",
    "<img src=/logo.png alt=Logo>",
    "<img src=/decor.png>",
    "</body></html>",
  ].join("");

  const page = parseHtml(
    "https://example.com/",
    minified,
    200,
    120,
    minified.length,
    null,
    "https://example.com/"
  );

  it("reads a meta description written without quotes", () => {
    expect(page.description).toBe("A description with spaces in it.");
  });

  it("reads a canonical written without quotes", () => {
    expect(page.canonical).toBe("https://example.com/");
  });

  it("reads robots meta written without quotes", () => {
    expect(page.robotsMeta).toBe("index,follow");
    expect(page.indexable).toBe(true);
  });

  it("reads hreflang alternates written without quotes", () => {
    expect(page.hreflangTags).toEqual([
      { lang: "en", href: "https://example.com/en/" },
    ]);
  });

  it("follows links written without quotes", () => {
    expect(page.internalOutlinks).toEqual([
      "https://example.com/contact",
      "https://example.com/pricing",
    ]);
  });

  it("still skips in-page anchors", () => {
    expect(page.links.some((l) => l.targetUrl.includes("top"))).toBe(false);
  });

  it("detects rel=nofollow written without quotes", () => {
    const nofollow = page.links.find((l) => l.targetUrl.endsWith("/pricing"));
    expect(nofollow?.isNofollow).toBe(true);
  });

  it("counts only the image that really has no alt", () => {
    expect(page.imageCount).toBe(2);
    expect(page.imagesMissingAlt).toBe(1);
  });
});

describe("parseHtml with quoted attribute values", () => {
  const quoted = [
    "<html><head><title>Quoted</title>",
    '<meta name="description" content="Still works">',
    '<link rel="canonical" href="https://example.com/">',
    '</head><body><a href="/a" rel="nofollow noopener">A</a>',
    '<img src="/x.png" alt="">',
    "</body></html>",
  ].join("");

  const page = parseHtml(
    "https://example.com/",
    quoted,
    200,
    100,
    quoted.length,
    null,
    "https://example.com/"
  );

  it("did not regress the quoted form", () => {
    expect(page.description).toBe("Still works");
    expect(page.canonical).toBe("https://example.com/");
    expect(page.links[0]?.isNofollow).toBe(true);
  });

  it("does not treat an empty alt as missing", () => {
    // alt="" is how a decorative image is marked up; it is not a defect.
    expect(page.imageCount).toBe(1);
    expect(page.imagesMissingAlt).toBe(0);
  });
});

/* ------------------------------------------------------------------ */
/*  parseHtml — cases the quote-only patterns used to get right        */
/* ------------------------------------------------------------------ */

function parse(html: string) {
  return parseHtml(
    "https://example.com/",
    html,
    200,
    100,
    html.length,
    null,
    "https://example.com/"
  );
}

describe("parseHtml attribute lookup edge cases", () => {
  it("keeps scanning when the first matching tag lacks the wanted attribute", () => {
    const page = parse(
      '<meta name="robots"><meta name="robots" content="noindex">' +
        '<link rel="canonical"><link rel="canonical" href="https://example.com/real">'
    );
    expect(page.robotsMeta).toBe("noindex");
    expect(page.indexable).toBe(false);
    expect(page.canonical).toBe("https://example.com/real");
  });

  it("tolerates a > inside a quoted attribute value", () => {
    const page = parse('<meta name="description" content="Before > After">');
    expect(page.description).toBe("Before > After");
  });

  it("does not read href written inside another attribute's value", () => {
    const page = parse(`<a onclick="go('href=/tracker')" href="/real">x</a>`);
    expect(page.internalOutlinks).toEqual(["https://example.com/real"]);
  });

  it("keeps the full query string of an unquoted href", () => {
    const page = parse("<a href=/search?q=shoes&page=2>x</a>");
    expect(page.internalOutlinks).toEqual([
      "https://example.com/search?q=shoes&page=2",
    ]);
  });

  it("treats a whitespace-only alt as present, like the quoted patterns did", () => {
    const page = parse('<img src="/a.png" alt=" "><img src="/b.png">');
    expect(page.imagesMissingAlt).toBe(1);
  });

  it("separates a decorative image from one with no alt at all", () => {
    const page = parse(
      '<img src="/logo.png" alt=""><img src="/decor.png"><img src="/hero.png" alt="Hero">'
    );
    expect(page.imageCount).toBe(3);
    // Only /decor.png is a defect: alt="" marks /logo.png decorative on purpose.
    expect(page.imagesMissingAlt).toBe(1);
  });
});

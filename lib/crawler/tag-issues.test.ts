import { describe, expect, it } from "vitest";
import {
  computeHealthScore,
  countsInHealthScore,
  issuesFromPage,
  issuesToStore,
  ogImageIssue,
  parseHtml,
  type IssueInput,
  type PageSnapshot,
} from "./engine";

const SEED = "https://quilltab.app/";

/** A parsed page: the head is what the test sets up, the rest is a complete page. */
function parsed(url: string, headTags: string, opts: { noindex?: boolean } = {}): PageSnapshot {
  const html =
    "<html><head><title>A page title that is long enough</title>" +
    '<meta name="description" content="A description of this page that is long enough to count as one.">' +
    `<link rel="canonical" href="${url}">` +
    (opts.noindex ? '<meta name="robots" content="noindex">' : "") +
    headTags +
    "</head><body><h1>Title</h1><p>Text</p></body></html>";
  return parseHtml(url, html, 200, 100, html.length, null, SEED);
}

const COMPLETE_SOCIAL =
  '<meta property="og:title" content="Q"><meta property="og:description" content="D">' +
  '<meta property="og:image" content="https://quilltab.app/og.png"><meta name="twitter:card" content="summary">';
const SITE_LD = '<script type="application/ld+json">{"@type":"WebSite","name":"Quilltab","url":"https://quilltab.app"}</script>';

const types = (issues: IssueInput[]) => issues.map((i) => i.type).sort();
const NEW_TYPES = ["INVALID_JSON_LD", "MISSING_SITE_SCHEMA", "INCOMPLETE_SCHEMA", "MISSING_OG_TAGS", "INVALID_OG_IMAGE", "MISSING_TWITTER_CARD"];
const tagIssues = (page: PageSnapshot, isHome?: boolean) =>
  issuesFromPage(page, SEED, isHome === undefined ? {} : { isHome }).filter((i) => NEW_TYPES.includes(i.type));

describe("structured data issues", () => {
  it("none on a complete home page", () => {
    expect(tagIssues(parsed(SEED, SITE_LD + COMPLETE_SOCIAL))).toEqual([]);
  });

  it("MISSING_SITE_SCHEMA on the home page only, as a warning with remediation", () => {
    const home = tagIssues(parsed(SEED, COMPLETE_SOCIAL));
    expect(home).toMatchObject([
      { type: "MISSING_SITE_SCHEMA", severity: "WARNING", message: "Home page has no Organization or WebSite schema" },
    ]);
    expect(home[0].details?.howToFix).toMatch(/Organization/);
    expect(tagIssues(parsed("https://quilltab.app/pricing", COMPLETE_SOCIAL))).toEqual([]);
  });

  it("the home page is where the seed led, even when it redirected away from /", () => {
    expect(types(tagIssues(parsed("https://quilltab.app/en", COMPLETE_SOCIAL), true))).toEqual(["MISSING_SITE_SCHEMA"]);
  });

  it("says which types the home page has instead", () => {
    const [issue] = tagIssues(parsed(SEED, '<script type="application/ld+json">{"@type":"WebPage"}</script>' + COMPLETE_SOCIAL));
    expect(issue.message).toBe("Home page has no Organization or WebSite schema (found: WebPage)");
  });

  it("INVALID_JSON_LD names the block and the parser's message", () => {
    const page = parsed(SEED, SITE_LD + '<script type="application/ld+json">{"@type": "Product",}</script>' + COMPLETE_SOCIAL);
    const [issue] = tagIssues(page);
    expect(issue).toMatchObject({ type: "INVALID_JSON_LD", severity: "WARNING" });
    expect(issue.message).toMatch(/^JSON-LD block 2 of 2 does not parse: /);
    expect(issue.details).toMatchObject({ blocks: 2, errors: [{ block: 2 }] });
  });

  it("INCOMPLETE_SCHEMA lists each type and what it lacks", () => {
    const ld = '<script type="application/ld+json">[{"@type":"Product","name":"Pro"},{"@type":"Organization"}]</script>';
    const [issue] = tagIssues(parsed("https://quilltab.app/pricing", ld + COMPLETE_SOCIAL));
    expect(issue).toMatchObject({
      type: "INCOMPLETE_SCHEMA",
      severity: "WARNING",
      message: "Product schema is missing offers, review or aggregateRating; Organization schema is missing name and url",
    });
  });
});

describe("social tag issues", () => {
  const url = "https://quilltab.app/blog/post";

  it("MISSING_OG_TAGS lists the missing tags, as info", () => {
    const [issue] = tagIssues(parsed(url, '<meta property="og:title" content="Q"><meta name="twitter:card" content="summary">'));
    expect(issue).toMatchObject({ type: "MISSING_OG_TAGS", severity: "INFO", message: "Missing og:description and og:image" });
    expect(issue.details).toMatchObject({ missing: ["og:description", "og:image"] });
  });

  it("INVALID_OG_IMAGE for an og:image that is not an absolute URL", () => {
    const head = COMPLETE_SOCIAL.replace("https://quilltab.app/og.png", "/img/og.png");
    expect(tagIssues(parsed(url, head))).toMatchObject([
      { type: "INVALID_OG_IMAGE", severity: "INFO", message: "og:image is not an absolute URL: /img/og.png" },
    ]);
  });

  it("MISSING_TWITTER_CARD when there is none", () => {
    const head = COMPLETE_SOCIAL.replace('<meta name="twitter:card" content="summary">', "");
    expect(tagIssues(parsed(url, head))).toMatchObject([{ type: "MISSING_TWITTER_CARD", severity: "INFO" }]);
  });

  it("all of them on a bare page", () => {
    expect(types(tagIssues(parsed(url, "")))).toEqual(["MISSING_OG_TAGS", "MISSING_TWITTER_CARD"]);
  });

  it("ogImageIssue: an issue for a non-200 or failed og:image, none for a skipped or fine one", () => {
    const page = parsed(url, COMPLETE_SOCIAL);
    expect(ogImageIssue({ ...page, ogImageCheck: { status: 200 } })).toBeNull();
    expect(ogImageIssue({ ...page, ogImageCheck: { skipped: "robots.txt" } })).toBeNull();
    expect(ogImageIssue({ ...page, ogImageCheck: null })).toBeNull();
    expect(ogImageIssue({ ...page, ogImageCheck: { status: 404 } })).toMatchObject({
      type: "INVALID_OG_IMAGE",
      severity: "INFO",
      message: "og:image returns HTTP 404: https://quilltab.app/og.png",
      details: { reason: "http_status", status: 404 },
    });
    expect(ogImageIssue({ ...page, ogImageCheck: { error: "timed out" } })).toMatchObject({
      message: "og:image could not be fetched: timed out: https://quilltab.app/og.png",
      details: { reason: "fetch_failed" },
    });
  });
});

describe("noindex pages", () => {
  it("have their tags read but no structured data or social tag issues", () => {
    const page = parsed(SEED, '<script type="application/ld+json">{bad</script>', { noindex: true });
    expect(page.indexable).toBe(false);
    expect(page.structuredData.errors).toHaveLength(1);
    expect(issuesFromPage(page, SEED, { isHome: true })).toEqual([]);
  });
});

describe("health score and stored issues", () => {
  const issue = (type: IssueInput["type"], severity: IssueInput["severity"]): IssueInput => ({ url: "u", type, severity, message: "m" });

  it("social tag issues never move the score; structured data issues do", () => {
    expect(countsInHealthScore("MISSING_OG_TAGS")).toBe(false);
    expect(countsInHealthScore("INVALID_OG_IMAGE")).toBe(false);
    expect(countsInHealthScore("MISSING_TWITTER_CARD")).toBe(false);
    expect(countsInHealthScore("INVALID_JSON_LD")).toBe(true);
    const pages = [{ url: "u", indexable: true, statusCode: 200 }];
    const social = Array.from({ length: 300 }, () => issue("MISSING_TWITTER_CARD", "INFO"));
    expect(computeHealthScore(social, pages)).toBe(100);
    expect(computeHealthScore([issue("INVALID_JSON_LD", "WARNING"), issue("MISSING_SITE_SCHEMA", "WARNING")], pages)).toBe(59);
  });

  it("keeps the most severe issues when a crawl has more than the limit, in crawl order within a severity", () => {
    const list = [
      ...Array.from({ length: 5 }, (_, i) => ({ ...issue("MISSING_OG_TAGS", "INFO"), url: `info-${i}` })),
      { ...issue("BROKEN_LINK", "CRITICAL"), url: "broken" },
      { ...issue("DUPLICATE_TITLE", "WARNING"), url: "dup-1" },
      { ...issue("DUPLICATE_TITLE", "WARNING"), url: "dup-2" },
    ];
    expect(issuesToStore(list, 4).map((i) => i.url)).toEqual(["broken", "dup-1", "dup-2", "info-0"]);
    expect(issuesToStore(list, 100)).toBe(list);
  });
});

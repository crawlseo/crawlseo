import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The indexing page: counts from the stored verdicts, a table whose every
// header sorts, and an empty state each for "no property" and "nothing inspected".

const { db } = vi.hoisted(() => ({
  db: {
    site: { findUnique: vi.fn() },
    indexStatus: { findMany: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "user-1" } })) }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

const { default: IndexingPage } = await import("./page");

const row = (path: string, extra: Record<string, unknown> = {}) => ({
  url: `https://quilltab.app/${path}`,
  verdict: "PASS",
  coverageState: "Submitted and indexed",
  lastCrawlTime: new Date("2026-11-01T08:30:00Z"),
  googleCanonical: null,
  userCanonical: null,
  inspectedAt: new Date("2026-11-03T04:00:00Z"),
  stateSince: new Date("2026-10-01T04:00:00Z"),
  ...extra,
});

const render = async () => renderToStaticMarkup(await IndexingPage({ params: Promise.resolve({ siteId: "site-1" }) }));

beforeEach(() => {
  db.site.findUnique.mockResolvedValue({ userId: "user-1", gscProperty: "sc-domain:quilltab.app" });
  db.indexStatus.findMany.mockResolvedValue([]);
});

describe("indexing page", () => {
  it("asks to connect Search Console when the site has no property", async () => {
    db.site.findUnique.mockResolvedValue({ userId: "user-1", gscProperty: null });
    const html = await render();
    expect(html).toContain("No Search Console property");
    expect(html).not.toContain("<table");
  });

  it("says nothing was inspected yet, and has no run button", async () => {
    const html = await render();
    expect(html).toContain("Nothing inspected yet");
    expect(html).not.toContain("<button");
  });

  it("counts indexed, not indexed and unknown, and lists a row each with its reason and the canonical flag", async () => {
    db.indexStatus.findMany.mockResolvedValue([
      row("a"),
      row("b", { verdict: "NEUTRAL", coverageState: "Crawled - currently not indexed", googleCanonical: "https://quilltab.app/other", userCanonical: "https://quilltab.app/b" }),
      row("c", { verdict: null, coverageState: null, lastCrawlTime: null }),
    ]);
    const html = await render();
    expect(html).toMatch(/Indexed<\/span><span[^>]*>1<\/span>/);
    expect(html).toMatch(/Not indexed<\/span><span[^>]*>1<\/span>/);
    expect(html).toMatch(/Unknown<\/span><span[^>]*>1<\/span>/);
    expect(html).toContain("Crawled - currently not indexed");
    expect(html).toContain("Google chose another");
    expect(html).toContain("Never");
    // Not indexed first, then unknown, then indexed.
    expect(html.indexOf("quilltab.app/b")).toBeLessThan(html.indexOf("quilltab.app/c"));
    expect(html.indexOf("quilltab.app/c")).toBeLessThan(html.indexOf("quilltab.app/a"));
    expect(html).not.toContain("—");
  });

  it("every column header sorts", async () => {
    db.indexStatus.findMany.mockResolvedValue([row("a")]);
    const html = await render();
    for (const label of ["URL", "State", "Reason", "Last crawl", "Canonical", "Inspected", "In this state since"]) {
      expect(html, label).toContain(`title="Sort by ${label}"`);
    }
  });
});

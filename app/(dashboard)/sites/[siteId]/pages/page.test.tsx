import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The Pages page with the stored index status: a status and a last crawl
// column, a page that dropped out of the index told from one never in it, and
// a sitemap URL out of the index listed even with no Search Console row.

const { db, getTopPages, getAiPageMetrics, getPagesHidden } = vi.hoisted(() => ({
  db: {
    site: { findUnique: vi.fn() },
    indexStatus: { findMany: vi.fn() },
    indexStatusChange: { findMany: vi.fn() },
  },
  getTopPages: vi.fn(),
  getAiPageMetrics: vi.fn(),
  getPagesHidden: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "user-1" } })) }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), useRouter: () => ({ refresh: vi.fn() }), usePathname: () => "/sites/site-1/pages" }));
vi.mock("@/lib/seo-metrics", async (orig) => ({ ...(await orig<object>()), getTopPages }));
vi.mock("@/lib/ai-search-metrics", () => ({ getAiPageMetrics }));
vi.mock("@/lib/hidden-queries", () => ({ getPagesHidden }));
vi.mock("@/lib/period-server", () => ({ getPeriod: vi.fn(async () => 28) }));
vi.mock("@/components/sites/sync-button", () => ({ SyncButton: () => null }));
vi.mock("@/components/ui/csv-export-button", () => ({ CsvExportButton: () => null }));

const { default: PagesPage } = await import("./page");

const page = (path: string, clicks: number) => ({ url: `https://quilltab.app/${path}`, position: 4.2, clicks, impressions: clicks * 10, ctr: 0.1 });
const status = (path: string, extra: Record<string, unknown> = {}) => ({
  url: `https://quilltab.app/${path}`,
  verdict: "PASS",
  coverageState: "Submitted and indexed",
  lastCrawlTime: new Date("2026-11-01T08:30:00Z"),
  inspectedAt: new Date("2026-11-03T04:00:00Z"),
  stateSince: new Date("2026-10-01T04:00:00Z"),
  ...extra,
});

const render = async () => renderToStaticMarkup(await PagesPage({ params: Promise.resolve({ siteId: "site-1" }) }));

beforeEach(() => {
  db.site.findUnique.mockResolvedValue({ userId: "user-1", domain: "quilltab.app" });
  db.indexStatus.findMany.mockResolvedValue([]);
  db.indexStatusChange.findMany.mockResolvedValue([]);
  getTopPages.mockResolvedValue([page("a", 30), page("unchecked", 20)]);
  getAiPageMetrics.mockResolvedValue(new Map());
  getPagesHidden.mockResolvedValue({ available: true, byUrl: new Map() });
});

describe("pages page with index status", () => {
  it("hides the index columns and filter until a check has stored something", async () => {
    const html = await render();
    expect(html).toContain("quilltab.app/a");
    expect(html).not.toContain("Index status");
    expect(html).not.toContain("Last crawl");
  });

  it("shows status and last crawl, tells dropped out from never indexed, and lists out-of-index URLs with no clicks", async () => {
    db.indexStatus.findMany.mockResolvedValue([
      status("a"),
      status("gone", { verdict: "NEUTRAL", coverageState: "Crawled - currently not indexed", lastCrawlTime: null }),
      status("new", { verdict: "NEUTRAL", coverageState: "Discovered - currently not indexed" }),
      status("odd", { verdict: null, coverageState: null }),
    ]);
    db.indexStatusChange.findMany.mockResolvedValue([{ url: "https://quilltab.app/gone" }]);
    const html = await render();

    expect(html).toContain('title="Sort by Index status"');
    expect(html).toContain('title="Sort by Last crawl"');
    expect(html).toContain("index status checked 3 Nov 2026");
    // Out of the index, no Search Console row: still listed. An unknown one with no row is not.
    expect(html).toContain("quilltab.app/gone");
    expect(html).toContain("quilltab.app/new");
    expect(html).not.toContain("quilltab.app/odd");
    expect(html).toContain("Dropped out");
    expect(html).toContain("Was indexed, now: Crawled - currently not indexed, since 1 Oct 2026");
    expect(html).toContain("Not checked");
    expect(html).toContain("Never");
    expect(html).toContain("1 Nov 2026");
    // The filter offers each state with its count.
    expect(html).toContain("Dropped out (1)");
    expect(html).toContain("Not indexed (1)");
    expect(html).toContain("Indexed (1)");
    expect(html).not.toContain("—");
  });
});

describe("pages page with Google AI data", () => {
  it("shows sortable AI columns, 0 for a page with no AI rows, and lists a page seen only in AI answers", async () => {
    getAiPageMetrics.mockResolvedValue(
      new Map([
        ["https://quilltab.app/a", { clicks: 7, impressions: 1234 }],
        ["https://quilltab.app/ai-only", { clicks: 1, impressions: 9 }],
      ])
    );
    const html = await render();

    expect(html).toContain('title="Sort by AI clicks"');
    expect(html).toContain('title="Sort by AI impressions"');
    expect(html).toContain("1,234");
    expect(html).toContain("quilltab.app/ai-only");
    // "unchecked" has no AI row: its AI cells read 0, not a dash.
    const unchecked = html.slice(html.indexOf("quilltab.app/unchecked"));
    const row = unchecked.slice(0, unchecked.indexOf("</tr>"));
    expect(row.match(/>0<\/span>/g)).toHaveLength(2);
  });
});

describe("pages page with hidden queries", () => {
  const figure = (total: number, query: number, impressions: [number, number]) => ({
    available: true,
    totalClicks: total,
    queryClicks: query,
    hiddenClicks: total - query,
    share: (total - query) / total,
    clamped: false,
    impressions: { total: impressions[0], hidden: impressions[0] - impressions[1], share: (impressions[0] - impressions[1]) / impressions[0], clamped: false },
  });

  it("shows a sortable Hidden column with the share and hidden clicks per page", async () => {
    getPagesHidden.mockResolvedValue({
      available: true,
      byUrl: new Map([
        ["https://quilltab.app/a", figure(30, 18, [300, 200])],
        ["https://quilltab.app/unchecked", figure(20, 0, [200, 0])],
      ]),
    });
    const html = await render();
    expect(html).toContain('title="Sort by Hidden"');
    expect(html).toContain("40.0%");
    expect(html).toContain("12 clicks");
    // A page no visible query lands on: all of its clicks are hidden.
    expect(html).toContain("100%");
    expect(html).toContain("20 clicks");
    expect(html).toContain("12 clicks from hidden queries; 100 impressions (33.3%)");
    expect(html).not.toContain("Not available for this period");
  });

  it("says Not available for this period when the period is not complete", async () => {
    getPagesHidden.mockResolvedValue({ available: false, byUrl: new Map() });
    const html = await render();
    expect(html).toContain("not available for this period");
    expect(html).not.toContain("from hidden queries");
  });
});

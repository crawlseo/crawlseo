import { beforeEach, describe, expect, it, vi } from "vitest";

// Backlinks are links from OTHER sites to this one, and only the provider knows them.
// The crawl sees the opposite direction: links from this site's pages to other sites.
// Those come back as outboundLinks and never as backlinks.

const { db, backlinksOverview, backlinksProfile } = vi.hoisted(() => ({
  db: {
    site: { findUnique: vi.fn() },
    apiKey: { findUnique: vi.fn() },
    crawl: { findFirst: vi.fn() },
    auditLink: { findMany: vi.fn() },
  },
  backlinksOverview: vi.fn(),
  backlinksProfile: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "user-1" } })) }));
vi.mock("@/lib/dataforseo/client", () => ({ backlinksOverview, backlinksProfile }));

import { GET } from "./route";

const get = () => GET(new Request("http://localhost/api/sites/site-1/backlinks"), { params: Promise.resolve({ siteId: "site-1" }) });

const OUTBOUND = { sourceUrl: "https://a.example/blog", targetUrl: "https://other.example/", anchorText: "Other" };
const overview = (total: number) => ({ totalBacklinks: total, referringDomains: total, dofollow: total, nofollow: 0 });

beforeEach(() => {
  vi.clearAllMocks();
  db.site.findUnique.mockResolvedValue({ userId: "user-1", domain: "a.example" });
  db.apiKey.findUnique.mockResolvedValue(null);
  db.crawl.findFirst.mockResolvedValue({ id: "crawl-1" });
  db.auditLink.findMany.mockResolvedValue([{ ...OUTBOUND, anchorText: "Other" }]);
});

describe("GET /api/sites/[siteId]/backlinks", () => {
  it("without a provider: no backlinks, the crawl's links as outboundLinks", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      source: "none",
      overview: null,
      backlinks: [],
      crawled: true,
      outboundLinks: [OUTBOUND],
    });
    expect(db.auditLink.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { crawlId: "crawl-1", isInternal: false } }));
    expect(backlinksOverview).not.toHaveBeenCalled();
  });

  it("without a crawl: crawled false and no outbound links", async () => {
    db.crawl.findFirst.mockResolvedValue(null);
    const body = await (await get()).json();
    expect(body).toEqual(expect.objectContaining({ source: "none", backlinks: [], crawled: false, outboundLinks: [] }));
  });

  it("with a provider: its backlinks, and the outbound links apart", async () => {
    db.apiKey.findUnique.mockResolvedValue({ encryptedLogin: "x" });
    const link = { referringDomain: "ref.example", sourceUrl: "https://ref.example/p", targetUrl: "https://a.example/", anchorText: "a", dofollow: true, firstSeen: null, lastSeen: null };
    backlinksOverview.mockResolvedValue(overview(1));
    backlinksProfile.mockResolvedValue([link]);
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      source: "dataforseo",
      overview: overview(1),
      backlinks: [link],
      crawled: true,
      outboundLinks: [OUTBOUND],
    });
  });

  it("with a provider that has none: a verified empty list", async () => {
    db.apiKey.findUnique.mockResolvedValue({ encryptedLogin: "x" });
    backlinksOverview.mockResolvedValue(overview(0));
    backlinksProfile.mockResolvedValue([]);
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(expect.objectContaining({ source: "dataforseo", backlinks: [] }));
  });

  it.each([
    ["the summary failed", null, []],
    ["the list failed", overview(3), null],
    ["the list came back empty while the summary counts backlinks", overview(3), []],
  ])("answers 502 when %s, never an empty list", async (_, ov, profile) => {
    db.apiKey.findUnique.mockResolvedValue({ encryptedLogin: "x" });
    backlinksOverview.mockResolvedValue(ov);
    backlinksProfile.mockResolvedValue(profile);
    const res = await get();
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.error).toMatch(/did not answer/);
    expect(body.backlinks).toBeUndefined();
  });

  it("answers 404 for a site of another user", async () => {
    db.site.findUnique.mockResolvedValue({ userId: "user-2", domain: "b.example" });
    expect((await get()).status).toBe(404);
    expect(db.auditLink.findMany).not.toHaveBeenCalled();
  });
});

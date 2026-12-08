import { beforeEach, describe, expect, it, vi } from "vitest";

const { auth, db, keywordResearch, fetchSuggestions } = vi.hoisted(() => ({
  auth: vi.fn(),
  db: { site: { findUnique: vi.fn() } },
  keywordResearch: vi.fn(),
  fetchSuggestions: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth }));
vi.mock("@/lib/db", () => ({ db }));
// DataForSEO is mocked: no paid call is made.
vi.mock("@/lib/dataforseo/client", () => ({ keywordResearch }));
vi.mock("@/lib/google/autocomplete", () => ({ fetchSuggestions }));

import { GET } from "./route";

const ROW = { keyword: "kaffe", volume: 12100, difficulty: 31, cpc: 0.8, competition: 0.4, trend: null };

function get(q = "kaffe") {
  const url = new URL("http://localhost/api/sites/site-1/keyword-research");
  url.searchParams.set("q", q);
  return GET(new Request(url), { params: Promise.resolve({ siteId: "site-1" }) });
}

function site(market: { marketCountry: string | null; marketLanguage: string | null }) {
  db.site.findUnique.mockResolvedValue({ userId: "user-1", domain: "example.se", ...market });
}

beforeEach(() => {
  vi.resetAllMocks();
  auth.mockResolvedValue({ user: { id: "user-1" } });
  site({ marketCountry: "SE", marketLanguage: "sv" });
  keywordResearch.mockResolvedValue([ROW]);
  fetchSuggestions.mockResolvedValue(["kaffe bryggare"]);
});

describe("GET /api/sites/[siteId]/keyword-research market", () => {
  it("asks DataForSEO in the site's market and says which market the numbers are for", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      source: "dataforseo",
      market: { label: "Sweden · Swedish", country: "SE", language: "sv" },
      keywords: [ROW],
    });
    expect(keywordResearch).toHaveBeenCalledWith(
      "user-1",
      "kaffe",
      expect.objectContaining({ locationCode: 2752, languageCode: "sv" })
    );
    expect(db.site.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ select: expect.objectContaining({ marketCountry: true, marketLanguage: true }) })
    );
  });

  it("uses United States / English for a site with no market, as before", async () => {
    site({ marketCountry: null, marketLanguage: null });
    const res = await get("coffee");
    expect((await res.json()).market).toEqual({ label: "United States · English", country: "US", language: "en" });
    expect(keywordResearch).toHaveBeenCalledWith(
      "user-1",
      "coffee",
      expect.objectContaining({ locationCode: 2840, languageCode: "en" })
    );
  });

  it("asks Google Autocomplete in the same language and country without a DataForSEO key", async () => {
    keywordResearch.mockResolvedValue(null);
    const res = await get();
    const body = await res.json();
    expect(body.source).toBe("autocomplete");
    expect(body.market.label).toBe("Sweden · Swedish");
    expect(fetchSuggestions).toHaveBeenCalledWith("kaffe", { language: "sv", country: "SE" });
  });

  it("refuses another user's site before any call", async () => {
    db.site.findUnique.mockResolvedValue({ userId: "someone-else", domain: "x.se", marketCountry: "SE", marketLanguage: "sv" });
    expect((await get()).status).toBe(404);
    expect(keywordResearch).not.toHaveBeenCalled();
  });
});

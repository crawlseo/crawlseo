import { beforeEach, describe, expect, it, vi } from "vitest";

// The real DataForSEO `related_keywords/live` item shape puts keyword
// difficulty under keyword_data.keyword_properties.keyword_difficulty — NOT
// keyword_data.keyword_info.keyword_difficulty. This test pins that mapping.
const RAW_DFS_ITEM = {
  keyword_data: {
    keyword: "keyword research",
    keyword_info: {
      search_volume: 246000,
      cpc: 4.72,
      competition: 0.87,
      monthly_searches: [
        { year: 2026, month: 8, search_volume: 246000 },
        { year: 2026, month: 7, search_volume: 201000 },
      ],
      // NB: no keyword_difficulty here
    },
    keyword_properties: {
      keyword_difficulty: 88,
      detected_language: "en",
      se_type: "related_keywords",
    },
    serp_info: {},
  },
  keyword: "keyword research",
};

const RAW_RESPONSE = {
  status_code: 20000,
  status_message: "Ok.",
  tasks: [
    {
      result: [
        {
          items: [RAW_DFS_ITEM],
        },
      ],
    },
  ],
};

vi.mock("@/lib/db", () => ({
  db: {
    apiKey: {
      findUnique: async () => ({
        encryptedLogin: "login",
        encryptedPassword: "password",
      }),
    },
  },
}));
vi.mock("@/lib/encryption", () => ({
  decrypt: (s: string) => s,
}));

import {
  backlinksOverview,
  backlinksProfile,
  domainOverview,
  keywordResearch,
} from "./client";
import { resolveMarket } from "./market";

const US = resolveMarket(null);
const SWEDEN = resolveMarket({ marketCountry: "SE", marketLanguage: "sv" });

describe("keywordResearch difficulty path", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => RAW_RESPONSE,
      }))
    );
  });

  it("reads difficulty from keyword_properties, where DataForSEO returns it", async () => {
    const results = await keywordResearch("user-1", "keyword research", US);
    expect(results).not.toBeNull();
    expect(results?.[0].keyword).toBe("keyword research");
    expect(results?.[0].volume).toBe(246000);
    // The API sends difficulty under keyword_properties (88), not keyword_info
    expect(results?.[0].difficulty).toBe(88);
  });
});

// Every DataForSEO request that takes a market carries the site's, never a
// hard-coded one. No real call is made: fetch is a mock that records bodies.
describe("the market each request carries", () => {
  const bodies: Array<{ url: string; body: Record<string, unknown> }> = [];

  beforeEach(() => {
    bodies.length = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        const [task] = JSON.parse(String(init.body));
        bodies.push({ url, body: task });
        return { ok: true, status: 200, json: async () => RAW_RESPONSE };
      })
    );
  });

  it("keyword research (related keywords) sends the site's location and language", async () => {
    await keywordResearch("user-1", "kaffe", SWEDEN);
    expect(bodies).toHaveLength(1);
    expect(bodies[0].url).toBe("https://api.dataforseo.com/v3/dataforseo_labs/google/related_keywords/live");
    expect(bodies[0].body).toEqual({ keyword: "kaffe", location_code: 2752, language_code: "sv", limit: 50 });
  });

  it("domain rank overview sends the site's location and language", async () => {
    await domainOverview("user-1", "example.se", SWEDEN);
    expect(bodies).toHaveLength(1);
    expect(bodies[0].url).toBe("https://api.dataforseo.com/v3/dataforseo_labs/google/domain_rank_overview/live");
    expect(bodies[0].body).toEqual({ target: "example.se", location_code: 2752, language_code: "sv" });
  });

  it("a site with no market sends United States / English, as before", async () => {
    await keywordResearch("user-1", "coffee", US);
    await domainOverview("user-1", "example.com", US);
    expect(bodies.map((b) => [b.body.location_code, b.body.language_code])).toEqual([
      [2840, "en"],
      [2840, "en"],
    ]);
  });

  it("backlinks requests take no market: the Backlinks API has none", async () => {
    await backlinksOverview("user-1", "example.se");
    await backlinksProfile("user-1", "example.se");
    expect(bodies).toHaveLength(2);
    for (const { body } of bodies) {
      expect(body).not.toHaveProperty("location_code");
      expect(body).not.toHaveProperty("language_code");
    }
  });
});

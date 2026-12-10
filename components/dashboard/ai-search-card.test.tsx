import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getAiSearchSummary } = vi.hoisted(() => ({ getAiSearchSummary: vi.fn() }));
vi.mock("@/lib/ai-search-metrics", () => ({ getAiSearchSummary }));
const hint = vi.hoisted(() => vi.fn(() => <p>cloud hint</p>));
vi.mock("@/components/dashboard/cloud-hint", () => ({ CloudHint: hint }));

import { AiSearchCard, cloudHintEnabled } from "./ai-search-card";

const render = async () => renderToStaticMarkup(await AiSearchCard({ siteId: "site-1", days: 28 }));

const summary = {
  web: { clicks: 22, impressions: 2160, ctr: 22 / 2160, pages: 79 },
  discover: { clicks: 0, impressions: 0, ctr: 0 },
  synced: true,
};

beforeEach(() => {
  getAiSearchSummary.mockResolvedValue(summary);
  delete process.env.CRAWLSEO_HIDE_CLOUD_HINT;
  delete process.env.CRAWLSEO_HIDE_CLOUD_PROMO;
});

describe("Google AI card", () => {
  it("shows clicks, impressions and CTR for the period with the honest note", async () => {
    const html = await render();
    expect(html).toContain("Google AI Overviews and AI Mode");
    expect(html).toContain("79 pages with AI impressions");
    expect(html).toContain(">22<");
    expect(html).toContain(">2,160<");
    expect(html).toContain(">1.02%<");
    expect(html).toContain("Per page only: Google gives no queries or positions for AI answers. The Gemini app is not included.");
    expect(html).not.toContain("Discover");
    expect(html).toContain("cloud hint");
  });

  it("adds Discover when it has impressions", async () => {
    getAiSearchSummary.mockResolvedValue({ ...summary, discover: { clicks: 3, impressions: 450, ctr: 3 / 450 } });
    expect(await render()).toContain("Discover generative AI features");
  });

  it("shows nothing yet, not zeros, before the first AI sync", async () => {
    getAiSearchSummary.mockResolvedValue({ ...summary, web: { clicks: 0, impressions: 0, ctr: 0, pages: 0 }, synced: false });
    const html = await render();
    expect(html).toContain("The first sync of AI data has not finished yet.");
    expect(html).toContain("Nothing yet");
  });

  it("leaves the hint out when the instance hides it", async () => {
    process.env.CRAWLSEO_HIDE_CLOUD_HINT = "true";
    expect(await render()).not.toContain("cloud hint");
  });
});

describe("cloud hint switch", () => {
  it("is on by default and off with either hide variable", () => {
    expect(cloudHintEnabled({})).toBe(true);
    expect(cloudHintEnabled({ CRAWLSEO_HIDE_CLOUD_HINT: " TRUE " })).toBe(false);
    expect(cloudHintEnabled({ CRAWLSEO_HIDE_CLOUD_PROMO: "true" })).toBe(false);
    expect(cloudHintEnabled({ CRAWLSEO_HIDE_CLOUD_HINT: "false" })).toBe(true);
  });
});

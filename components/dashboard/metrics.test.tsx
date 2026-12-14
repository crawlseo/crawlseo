import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getSitePeriodMetrics } = vi.hoisted(() => ({ getSitePeriodMetrics: vi.fn() }));
vi.mock("@/lib/seo-metrics", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/seo-metrics")>()),
  getSitePeriodMetrics,
}));
vi.mock("@/lib/db", () => ({ db: {} }));

import { DashboardMetrics } from "./metrics";
import type { SitePeriodMetrics } from "@/lib/seo-metrics";

const coverage = (complete: boolean, missingDays = 0) => ({
  startDate: "2026-11-14",
  endDate: "2026-12-11",
  days: 28,
  coveredDays: 28 - missingDays,
  emptyDays: 0,
  missingDays,
  truncatedDays: 0,
  complete,
});

const metrics = (over: Partial<SitePeriodMetrics>): SitePeriodMetrics => ({
  current: { clicks: 1200, impressions: 40_000, avgPosition: 8.2, avgCtr: 0.03, uniqueKeywords: 10 },
  previous: { clicks: 0, impressions: 0, avgPosition: 0, avgCtr: 0, uniqueKeywords: 0 },
  deltas: { clicks: 0, impressions: 0, avgPosition: 0, avgCtr: 0 },
  source: "totals",
  partial: false,
  coverage: { current: coverage(true), previous: coverage(false, 28) },
  comparison: "no-previous",
  ...over,
});

const render = async () => renderToStaticMarkup(await DashboardMetrics({ siteId: "s1", days: 28 }));

beforeEach(() => getSitePeriodMetrics.mockReset());

describe("Overview cards", () => {
  it("first sync: no previous period, no +100% and no change in places", async () => {
    getSitePeriodMetrics.mockResolvedValue(metrics({}));
    const html = await render();
    expect(html.match(/No previous period yet/g)).toHaveLength(4);
    expect(html).not.toContain("100");
    expect(html).not.toContain("places");
    expect(html).not.toContain("No change");
  });

  it("New traffic when the period before is a verified zero", async () => {
    getSitePeriodMetrics.mockResolvedValue(metrics({ comparison: "new-traffic", coverage: { current: coverage(true), previous: coverage(true) } }));
    const html = await render();
    expect(html.match(/New traffic/g)).toHaveLength(2);
    expect(html.match(/No previous period yet/g)).toHaveLength(2);
  });

  it("shows the change when both periods are covered", async () => {
    getSitePeriodMetrics.mockResolvedValue(
      metrics({
        comparison: "delta",
        previous: { clicks: 1000, impressions: 40_000, avgPosition: 9.2, avgCtr: 0.025, uniqueKeywords: 9 },
        deltas: { clicks: 20, impressions: 0, avgPosition: 1, avgCtr: 20 },
        coverage: { current: coverage(true), previous: coverage(true) },
      })
    );
    const html = await render();
    expect(html).toContain("+20.0%");
    expect(html).toContain("+1.0 places");
    expect(html).toContain("+0.5 pt");
  });

  it("marks totals summed from old Page rows as partial data", async () => {
    getSitePeriodMetrics.mockResolvedValue(metrics({ source: "pages", partial: true, comparison: "delta" }));
    expect(await render()).toContain("Partial data: these totals add up stored pages and can undercount.");
  });

  it("says how many days of the period are not in yet", async () => {
    getSitePeriodMetrics.mockResolvedValue(
      metrics({ comparison: "current-incomplete", coverage: { current: coverage(false, 2), previous: coverage(true) } })
    );
    const html = await render();
    expect(html).toContain("Latest days not in yet");
    expect(html).toContain("2 of 28 days from 14 Nov to 11 Dec are not in yet.");
  });
});

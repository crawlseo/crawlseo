import { db } from "@/lib/db";
import { getDateRange } from "@/lib/date-utils";

/*
 * Reads of Google's generative AI data (AiSearchPage, AiSearchDaily) for the
 * selected period. A page or a period with no rows has 0 AI clicks and 0 AI
 * impressions: Google sends no rows when there were no AI impressions.
 */

export type AiTotals = { clicks: number; impressions: number; ctr: number };

export type AiSearchSummary = {
  /** AI Overviews and AI Mode in Search. */
  web: AiTotals & { pages: number };
  /** Generative AI features in Discover. */
  discover: AiTotals;
  /** Whether the first AI sync of the current property has finished. */
  synced: boolean;
};

function range(days: number) {
  const { start, end } = getDateRange(days);
  return { gte: new Date(`${start}T00:00:00.000Z`), lte: new Date(`${end}T23:59:59.999Z`) };
}

const totals = (clicks: number, impressions: number): AiTotals => ({
  clicks,
  impressions,
  ctr: impressions > 0 ? clicks / impressions : 0,
});

/** AI clicks and impressions per page URL in Search (AI Overviews and AI Mode). */
export async function getAiPageMetrics(
  siteId: string,
  days: number
): Promise<Map<string, { clicks: number; impressions: number }>> {
  const rows = await db.aiSearchPage.groupBy({
    by: ["url"],
    where: { siteId, searchType: "web", date: range(days) },
    _sum: { clicks: true, impressions: true },
  });
  return new Map(rows.map((r) => [r.url, { clicks: r._sum.clicks ?? 0, impressions: r._sum.impressions ?? 0 }]));
}

/**
 * Site totals for the period. Clicks and impressions come from Google's own
 * daily totals for the property, so they match the Search Console report;
 * the page count is the pages with at least one AI impression.
 */
export async function getAiSearchSummary(siteId: string, days: number): Promise<AiSearchSummary> {
  const date = range(days);
  const [site, daily, pages] = await Promise.all([
    db.site.findUnique({ where: { id: siteId }, select: { gscProperty: true, aiSearchBackfilledFor: true } }),
    db.aiSearchDaily.groupBy({
      by: ["searchType"],
      where: { siteId, date },
      _sum: { clicks: true, impressions: true },
    }),
    db.aiSearchPage.findMany({
      where: { siteId, searchType: "web", date, impressions: { gt: 0 } },
      select: { url: true },
      distinct: ["url"],
    }),
  ]);
  const sum = (type: string) => {
    const row = daily.find((d) => d.searchType === type);
    return totals(row?._sum.clicks ?? 0, row?._sum.impressions ?? 0);
  };
  return {
    web: { ...sum("web"), pages: pages.length },
    discover: sum("discover"),
    synced: Boolean(site?.gscProperty) && site?.aiSearchBackfilledFor === site?.gscProperty,
  };
}

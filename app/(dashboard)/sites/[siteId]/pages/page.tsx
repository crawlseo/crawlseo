import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { getTopPages } from "@/lib/seo-metrics";
import { getAiPageMetrics } from "@/lib/ai-search-metrics";
import { getPagesHidden, type HiddenFigure } from "@/lib/hidden-queries";
import { getDateRange } from "@/lib/date-utils";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { SyncButton } from "@/components/sites/sync-button";
import { CsvExportButton } from "@/components/ui/csv-export-button";
import { PagesTable, type IndexState, type PageRowData } from "@/components/sites/pages-table";
import { formatDay } from "@/lib/format";
import { getPeriod } from "@/lib/period-server";
import { periodPhrase } from "@/lib/period";
import { siteMetadata } from "@/lib/page-title";

export const generateMetadata = siteMetadata("Pages");

interface PagesPageProps {
  params: Promise<{ siteId: string }>;
}

export default async function PagesPage({ params }: PagesPageProps) {
  const session = await auth();
  const { siteId } = await params;

  const site = await db.site.findUnique({
    where: { id: siteId },
    select: { userId: true, domain: true },
  });

  if (!site || site.userId !== session?.user?.id) {
    redirect("/sites");
  }

  const days = await getPeriod();
  const [pages, statuses, wereIndexed, aiByUrl, hidden] = await Promise.all([
    getTopPages(siteId, days, 100),
    db.indexStatus.findMany({
      where: { siteId },
      select: { url: true, verdict: true, coverageState: true, lastCrawlTime: true, inspectedAt: true, stateSince: true },
    }),
    db.indexStatusChange.findMany({ where: { siteId, fromVerdict: "PASS" }, select: { url: true }, distinct: ["url"] }),
    getAiPageMetrics(siteId, days),
    getPagesHidden(siteId, getDateRange(days)),
  ]);

  // PASS is indexed, any other verdict is not, no verdict is unknown. A page
  // out of the index now that was in it before has dropped out.
  const dropped = new Set(wereIndexed.map((c) => c.url));
  const stateOf = (verdict: string | null, url: string): IndexState =>
    verdict === null ? "unknown" : verdict === "PASS" ? "indexed" : dropped.has(url) ? "dropped" : "not_indexed";
  const byUrl = new Map(statuses.map((s) => [s.url, s]));
  const indexFields = (url: string): Pick<PageRowData, "indexState" | "reason" | "lastCrawlTime" | "stateSince"> => {
    const s = byUrl.get(url);
    if (!s) return { indexState: null, reason: null, lastCrawlTime: null, stateSince: null };
    return {
      indexState: stateOf(s.verdict, url),
      reason: s.coverageState,
      lastCrawlTime: s.lastCrawlTime?.toISOString() ?? null,
      stateSince: s.stateSince.toISOString(),
    };
  };

  // Google sends no row for a page without AI impressions: that is 0, not unknown.
  const aiFields = (url: string): Pick<PageRowData, "aiClicks" | "aiImpressions"> => {
    const ai = aiByUrl.get(url);
    return { aiClicks: ai?.clicks ?? 0, aiImpressions: ai?.impressions ?? 0 };
  };

  // Clicks from anonymised queries: the page's rows minus its query rows (lib/hidden-queries.ts).
  const hiddenFields = (url: string): Pick<PageRowData, "hidden"> => {
    const f: HiddenFigure | undefined = hidden.byUrl.get(url);
    if (!f?.available) return { hidden: null };
    return {
      hidden: {
        clicks: f.hiddenClicks,
        share: f.share,
        clamped: f.clamped,
        impressions: f.impressions?.hidden ?? null,
        impressionShare: f.impressions?.share ?? null,
      },
    };
  };

  const rows: PageRowData[] = pages.map((p) => ({
    url: p.url,
    position: p.position,
    clicks: p.clicks,
    impressions: p.impressions,
    ctr: p.ctr,
    ...aiFields(p.url),
    ...indexFields(p.url),
    ...hiddenFields(p.url),
  }));
  // A page out of the index gets no clicks, so it would not be listed: add it,
  // so the status filter finds it.
  const listed = new Set(pages.map((p) => p.url));
  for (const s of statuses) {
    if (listed.has(s.url) || s.verdict === null || s.verdict === "PASS") continue;
    rows.push({ url: s.url, position: null, clicks: null, impressions: null, ctr: null, hidden: null, ...aiFields(s.url), ...indexFields(s.url) });
    listed.add(s.url);
  }
  // A page seen in AI answers but outside the top pages is listed too, so
  // sorting by AI clicks finds it.
  for (const [url, ai] of aiByUrl) {
    if (listed.has(url) || ai.impressions === 0) continue;
    rows.push({ url, position: null, clicks: null, impressions: null, ctr: null, hidden: null, ...aiFields(url), ...indexFields(url) });
  }
  const lastInspectedAt = statuses.length ? new Date(Math.max(...statuses.map((s) => s.inspectedAt.getTime()))) : null;

  return (
    <div>
      <PageHeader
        title="Pages"
        description={`Landing pages from Search Console, over ${periodPhrase(days)}. AI columns: Google AI Overviews and AI Mode.`}
        slot={{ kind: "period", days }}
        reserveStatus
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <CsvExportButton siteId={siteId} type="pages" />
            <SyncButton siteId={siteId} />
          </div>
        }
      />

      {rows.length === 0 ? (
        <EmptyState
          illustration="empty-pages"
          title="No pages yet"
          description="Sync GSC to pull page-level clicks, impressions, and positions."
        />
      ) : (
        <PagesTable
          domain={site.domain}
          rows={rows}
          indexChecked={lastInspectedAt ? formatDay(lastInspectedAt, { year: true }) : null}
          hiddenAvailable={hidden.available}
        />
      )}
    </div>
  );
}

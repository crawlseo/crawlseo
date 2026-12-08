import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { getTopPages } from "@/lib/seo-metrics";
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
  const [pages, statuses, wereIndexed] = await Promise.all([
    getTopPages(siteId, days, 100),
    db.indexStatus.findMany({
      where: { siteId },
      select: { url: true, verdict: true, coverageState: true, lastCrawlTime: true, inspectedAt: true, stateSince: true },
    }),
    db.indexStatusChange.findMany({ where: { siteId, fromVerdict: "PASS" }, select: { url: true }, distinct: ["url"] }),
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

  const rows: PageRowData[] = pages.map((p) => ({
    url: p.url,
    position: p.position,
    clicks: p.clicks,
    impressions: p.impressions,
    ctr: p.ctr,
    ...indexFields(p.url),
  }));
  // A page out of the index gets no clicks, so it would not be listed: add it,
  // so the status filter finds it.
  const listed = new Set(pages.map((p) => p.url));
  for (const s of statuses) {
    if (listed.has(s.url) || s.verdict === null || s.verdict === "PASS") continue;
    rows.push({ url: s.url, position: null, clicks: null, impressions: null, ctr: null, ...indexFields(s.url) });
  }
  const lastInspectedAt = statuses.length ? new Date(Math.max(...statuses.map((s) => s.inspectedAt.getTime()))) : null;

  return (
    <div>
      <PageHeader
        title="Pages"
        description={`Landing pages from Search Console, over ${periodPhrase(days)}.`}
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
        />
      )}
    </div>
  );
}

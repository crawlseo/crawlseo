import Link from "next/link";
import { crawlPageCeiling } from "@/lib/jobs/policy";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { DashboardMetrics } from "@/components/dashboard/metrics";
import { TrafficChart } from "@/components/dashboard/traffic-chart";
import { TopKeywords } from "@/components/dashboard/top-keywords";
import { AiSearchCard } from "@/components/dashboard/ai-search-card";
import { HiddenQueriesCard } from "@/components/dashboard/hidden-queries-card";
import { Page } from "@/components/ui/page";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { SyncButton } from "@/components/sites/sync-button";
import {
  CrawlButton,
  VitalsButton,
} from "@/components/sites/action-buttons";
import { CsvExportButton } from "@/components/ui/csv-export-button";
import { getAllOpportunities } from "@/lib/seo-opportunities";
import { countVisibleIssues } from "@/lib/crawler/issue-filter";
import { getNoindexWarning } from "@/lib/crawler/noindex-warning";
import { NoindexWarningNotice } from "@/components/sites/noindex-warning";
import { getCrawlActivity } from "@/lib/jobs/site-jobs";
import { cn } from "@/lib/utils";
import { getPeriod } from "@/lib/period-server";
import { periodPhrase } from "@/lib/period";
import { siteMetadata } from "@/lib/page-title";

export const generateMetadata = siteMetadata("Overview");

interface SitePageProps {
  params: Promise<{ siteId: string }>;
}

export default async function SiteOverviewPage({ params }: SitePageProps) {
  const session = await auth();
  const { siteId } = await params;

  const site = await db.site.findUnique({
    where: { id: siteId },
    select: {
      userId: true,
      domain: true,
      gscProperty: true,
      _count: { select: { keywords: true, pages: true } },
      // The last finished import. The chart fetches its days itself, so it starts again when this changes.
      gscImports: { where: { finishedAt: { not: null } }, orderBy: { finishedAt: "desc" }, take: 1, select: { id: true } },
    },
  });

  if (!site || site.userId !== session?.user?.id) {
    redirect("/sites");
  }

  const latestCrawl = await db.crawl.findFirst({
    where: { siteId, status: "COMPLETED" },
    orderBy: { finishedAt: "desc" },
    select: { id: true, healthScore: true, finishedAt: true },
  });
  // Counted live with the Crawl / Audit page's rules, so both screens agree,
  // also for crawls stored before issuesFound left out the internal rows.
  const [latestIssueCount, latestPageCount, noindexWarning] = latestCrawl
    ? await Promise.all([
        countVisibleIssues(db, latestCrawl.id),
        db.auditPage.count({ where: { crawlId: latestCrawl.id } }),
        getNoindexWarning(db, latestCrawl.id),
      ])
    : [0, 0, null];
  // A crawl in progress, or the failure of the last attempt since latestCrawl (#57).
  const crawlActivity = await getCrawlActivity(db, siteId, latestCrawl?.finishedAt ?? null);

  const latestVital = await db.vitalsReport.findFirst({
    where: { siteId },
    orderBy: { date: "desc" },
    select: { perfScore: true, lcp: true, url: true },
  });

  // Search Console anonymises the query dimension on low-traffic sites, so a
  // synced site can have pages but no keywords. Either one means data arrived.
  const hasData = site._count.keywords > 0 || site._count.pages > 0;

  const days = await getPeriod();
  const opportunities = hasData ? await getAllOpportunities(siteId, days) : null;

  return (
    <Page
      header={{
        title: "Overview",
        description: `Search Console, ${periodPhrase(days)} against the period before.`,
        slot: { kind: "period", days },
        reserveStatus: true,
        actions: (
          <>
            <SyncButton siteId={siteId} />
            <CrawlButton siteId={siteId} pageCeiling={crawlPageCeiling()} />
            <VitalsButton siteId={siteId} />
          </>
        ),
      }}
    >
      {noindexWarning && (
        <NoindexWarningNotice warning={noindexWarning} href={`/sites/${siteId}/crawl?pages=noindex#crawled-pages`} />
      )}

      {!hasData ? (
        <EmptyState
          illustration="empty-gsc-wait"
          title="Waiting for GSC data"
          description={`Run a sync to pull keywords, pages, and traffic for ${periodPhrase(days)}.`}
        />
      ) : (
        <div className="flex flex-col gap-section">
          <DashboardMetrics siteId={siteId} days={days} />
          <TrafficChart key={site.gscImports[0]?.id} siteId={siteId} days={days} />
          {site.gscProperty && <HiddenQueriesCard siteId={siteId} days={days} />}
          {site.gscProperty && <AiSearchCard siteId={siteId} days={days} />}

          <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <TopKeywords siteId={siteId} days={days} />

            <Card className="self-start">
              <CardHeader title="Site checks" />
              <CheckRow
                label="Crawl health"
                value={
                  noindexWarning
                    ? "Most pages noindex"
                    : latestCrawl?.healthScore != null
                      ? `${latestCrawl.healthScore}/100`
                      : "n/a"
                }
                tone={noindexWarning ? "warning" : undefined}
              />
              <CheckRow
                label="Crawl"
                value={
                  latestCrawl
                    ? `${latestPageCount} pages · ${latestIssueCount} issues`
                    : "Not run yet"
                }
              />
              {crawlActivity.active && (
                <CheckRow label="Last crawl" value={crawlActivity.active.status === "QUEUED" ? "Queued" : "Running"} />
              )}
              {crawlActivity.failed && (
                <div className="flex flex-col gap-0.5">
                  <CheckRow label="Last crawl" value="Failed" tone="danger" />
                  <p className="text-caption text-muted-foreground">
                    {crawlActivity.failed.error ?? "No reason was recorded."}
                  </p>
                </div>
              )}
              <CheckRow label="Opportunities" value={String(opportunities?.feed.length ?? 0)} />
              <CheckRow
                label="Latest perf score"
                value={latestVital?.perfScore != null ? String(latestVital.perfScore) : "n/a"}
              />
              {latestVital?.url && (
                <div className="flex items-baseline justify-between gap-3 text-small">
                  <span className="shrink-0 text-text">Tested URL</span>
                  <span className="truncate font-data text-caption text-text-strong" title={latestVital.url}>
                    {latestVital.url.replace(/^https?:\/\//, "")}
                  </span>
                </div>
              )}
              <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-border-soft pt-3 text-small">
                <Link href={`/sites/${siteId}/crawl`} className="text-link">
                  Crawl / Audit
                </Link>
                <Link href={`/sites/${siteId}/opportunities`} className="text-link">
                  Opportunities
                </Link>
                <Link href={`/sites/${siteId}/vitals`} className="text-link">
                  Vitals
                </Link>
              </div>
            </Card>
          </div>

          <div className="flex flex-wrap gap-2">
            <CsvExportButton siteId={siteId} type="keywords" />
            <CsvExportButton siteId={siteId} type="pages" />
          </div>
        </div>
      )}
    </Page>
  );
}

function CheckRow({ label, value, tone }: { label: string; value: string; tone?: "danger" | "warning" }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-small">
      <span className="text-text">{label}</span>
      {/* Numbers in mono; words in Inter. */}
      <span
        className={cn(
          /^[\d.,/%]+$/.test(value) ? "font-data" : "font-medium",
          tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "text-text-strong"
        )}
      >
        {value}
      </span>
    </div>
  );
}

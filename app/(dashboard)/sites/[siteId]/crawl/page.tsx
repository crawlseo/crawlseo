import type { ReactNode } from "react";
import { auth } from "@/lib/auth";
import { crawlPageCeiling } from "@/lib/jobs/policy";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { CrawlButton } from "@/components/sites/action-buttons";
import { CrawlStatusPoller } from "@/components/sites/crawl-status-poller";
import { CrawlFailedNotice } from "@/components/sites/crawl-failed-notice";
import { CrawledPagesTable, type IndexFilter } from "@/components/sites/crawled-pages-table";
import { parseTagsFilter } from "@/components/sites/crawled-pages-filters";
import { TagsPanels } from "@/components/sites/tags-panels";
import { NoindexWarningNotice } from "@/components/sites/noindex-warning";
import { getNoindexWarning } from "@/lib/crawler/noindex-warning";
import { RobotsPanel } from "@/components/sites/robots-panel";
import { LlmsTxtPanel } from "@/components/sites/llms-txt-panel";
import { cn } from "@/lib/utils";
import { formatDay } from "@/lib/format";
import { countVisibleIssuesByType, getVisibleIssues } from "@/lib/crawler/issue-filter";
import { pageTags, summarizeTags, tagColumns } from "@/lib/crawler/tag-summary";
import { IssueType } from "@prisma/client";
import { getCrawlActivity } from "@/lib/jobs/site-jobs";
import {
  crawledPageColumns,
  getCrawlLlmsTxtReport,
  getCrawlPageStats,
  getCrawlRobotsReport,
} from "@/lib/crawler/page-stats";
import { Pill } from "@/components/ui/pill";
import { tableClasses } from "@/components/ui/table";
import { ScrollRegion } from "@/components/ui/scroll-region";
import { siteMetadata } from "@/lib/page-title";

export const generateMetadata = siteMetadata("Crawl / Audit");

const ISSUE_ROWS = 200;

interface Props {
  params: Promise<{ siteId: string }>;
  searchParams?: Promise<{ pages?: string | string[]; tags?: string | string[]; issue?: string | string[] }>;
}

export default async function CrawlPage({ params, searchParams }: Props) {
  const session = await auth();
  const { siteId } = await params;
  // ?pages=noindex opens the Crawled pages table on its noindex filter, and
  // ?tags=no_schema or missing_og on that tags filter. ?issue=TYPE lists the
  // issues of one type.
  const query = (await searchParams) ?? {};
  const pagesParam = query.pages;
  const initialFilter: IndexFilter = pagesParam === "noindex" || pagesParam === "indexable" ? pagesParam : "all";
  const initialTags = parseTagsFilter(query.tags);
  const issueType = (Object.values(IssueType) as string[]).includes(String(query.issue))
    ? (query.issue as IssueType)
    : undefined;

  const site = await db.site.findUnique({
    where: { id: siteId },
    select: { userId: true, domain: true },
  });
  if (!site || site.userId !== session?.user?.id) redirect("/sites");

  const latest = await db.crawl.findFirst({
    where: { siteId, status: "COMPLETED" },
    orderBy: { finishedAt: "desc" },
  });

  // A crawl job queued or running, or the failure of the last attempt since
  // `latest`. A crawl whose process died shows as failed or queued again, not
  // in progress (#57).
  const { active: activeCrawl, failed: failedCrawl } = await getCrawlActivity(
    db,
    siteId,
    latest?.finishedAt ?? null
  );

  // Issues a user sees (no crawl summary or content score rows). The table
  // lists up to ISSUE_ROWS of them; the counts cover all of them.
  const [{ issues, total: issueTotal, bySeverity }, issueTypes] = latest
    ? await Promise.all([getVisibleIssues(db, latest.id, ISSUE_ROWS, issueType), countVisibleIssuesByType(db, latest.id)])
    : [{ issues: [], total: 0, bySeverity: { CRITICAL: 0, WARNING: 0, INFO: 0 } }, []];
  const shownTotal = issueType ? (issueTypes.find((t) => t.type === issueType)?.count ?? 0) : issueTotal;

  // Page counts come from the database over every stored page, and the table
  // gets every row (a crawl stores at most 2000), so no count depends on a
  // capped list (#56).
  const [pageStats, auditPages, robotsReport, noindexWarning, llmsTxtReport] = latest
    ? await Promise.all([
        getCrawlPageStats(db, latest.id),
        db.auditPage.findMany({
          where: { crawlId: latest.id },
          orderBy: [{ contentScore: "desc" }, { url: "asc" }],
          select: { ...crawledPageColumns, ...tagColumns },
        }),
        getCrawlRobotsReport(db, latest.id),
        getNoindexWarning(db, latest.id),
        getCrawlLlmsTxtReport(db, latest.id),
      ])
    : [{ pages: 0, avgContentScore: null, orphans: 0, noindex: 0 }, [], null, null, null];
  const { avgContentScore, orphans: orphanCount, noindex: noindexCount } = pageStats;
  const tagSummary = summarizeTags(auditPages);
  const pageRows = auditPages.map((p) => {
    const tags = pageTags(p);
    return {
      id: p.id,
      url: p.url,
      statusCode: p.statusCode,
      contentScore: p.contentScore,
      wordCount: p.wordCount,
      h1Count: p.h1Count,
      imageCount: p.imageCount,
      imagesMissingAlt: p.imagesMissingAlt,
      internalLinks: p.internalLinks,
      responseTimeMs: p.responseTimeMs,
      indexable: p.indexable,
      noindexSource: p.noindexSource,
      // Only for pages that count (fetched and indexable), as in the summary.
      tags: tags.checked && tags.counted
        ? {
            schemaTypes: tags.schemaTypes,
            schemaProblem: tags.jsonLdErrors.length > 0 || tags.incompleteSchema.length > 0,
            missingOg: tags.missingOg,
            ogImageNote: tags.ogImageState === "broken" ? tags.ogImageNote : null,
            twitterCard: tags.twitterCard !== null,
          }
        : null,
    };
  });
  const crawlHref = `/sites/${siteId}/crawl`;
  const tagHrefs = {
    pages: (filter: string) => `${crawlHref}?tags=${filter}#crawled-pages`,
    issues: (type: string) => `${crawlHref}?issue=${type}#issues`,
  };

  const crawledAt = latest?.finishedAt ? formatDay(latest.finishedAt, { time: true }) : null;

  return (
    <div>
      <PageHeader
        title="Crawl / Audit"
        description="Titles, links, sitemap and on-page content of every crawled page."
        slot={{ kind: "as-of", date: latest?.finishedAt ?? null }}
        meta={
          latest
            ? `Crawl ${crawledAt} · ${plural(pageStats.pages, "page")} crawled`
            : "No crawl yet"
        }
        actions={<CrawlButton siteId={siteId} pageCeiling={crawlPageCeiling()} />}
      />

      {/* Queued or running crawl indicator */}
      {activeCrawl && (
        <CrawlStatusPoller key={activeCrawl.jobId} jobId={activeCrawl.jobId} status={activeCrawl.status} />
      )}
      {failedCrawl && <CrawlFailedNotice error={failedCrawl.error} finishedAt={failedCrawl.finishedAt} />}

      {!latest ? (
        <EmptyState
          illustration="empty-crawl"
          title="No crawl yet"
          description="Run a crawl to check titles, H1s, canonicals, broken pages, sitemap coverage, and on-page content scores."
        />
      ) : (
        <div className="flex flex-col gap-5">
          {noindexWarning && (
            <NoindexWarningNotice warning={noindexWarning} href={`/sites/${siteId}/crawl?pages=noindex#crawled-pages`} />
          )}
          <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
            <div className="panel col-span-2 flex flex-col gap-2.5 px-5 py-[18px] lg:col-span-1">
              <span className="text-[13px] leading-5 text-muted-foreground">Health</span>
              <span className="font-data text-[40px] leading-[44px] font-medium tracking-[-0.03em] text-text-strong">
                {latest.healthScore ?? "n/a"}
                <span className="ml-1 text-[15px] tracking-normal text-muted-foreground">/100</span>
              </span>
              <span className="mono-label text-[11px] leading-[1.5] text-muted-foreground">
                Latest completed crawl · content avg {avgContentScore ?? "n/a"}/100
              </span>
              {noindexWarning && (
                <span className="text-caption text-warning">
                  Not a healthy result: most pages are noindex and not scored
                </span>
              )}
            </div>
            <CountCard label="Critical" n={bySeverity.CRITICAL} note="Blocks indexing or users" tone="danger" />
            <CountCard label="Warning" n={bySeverity.WARNING} note="Hurts ranking" tone="warning" />
            <CountCard label="Info" n={bySeverity.INFO} note="Worth knowing" />
          </div>

          <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-[2.3fr_1fr]">
            {/* Issues list with remediation */}
            <section id="issues" className="panel scroll-mt-6 overflow-hidden">
              <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pt-4 pb-1.5">
                <h2 className="text-[15px] leading-5 font-semibold">Issues</h2>
                <span className="mono-label text-[11px] text-muted-foreground">
                  {issueType ? `${shownTotal} of ${plural(issueTotal, "issue")}` : plural(issueTotal, "issue")}
                </span>
              </div>
              {issueTypes.length > 1 && (
                <nav aria-label="Filter issues by type" className="px-4 pt-1 pb-2.5">
                  <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[12px] leading-5">
                    <li>
                      <IssueFilterLink href={`${crawlHref}#issues`} current={!issueType}>
                        All
                      </IssueFilterLink>
                    </li>
                    {issueTypes.map((t) => (
                      <li key={t.type}>
                        <IssueFilterLink href={`${crawlHref}?issue=${t.type}#issues`} current={issueType === t.type}>
                          {issueTypeLabel(t.type)} <span className="font-data">{t.count}</span>
                        </IssueFilterLink>
                      </li>
                    ))}
                  </ul>
                </nav>
              )}
              {shownTotal === 0 ? (
                <p className="px-4 pt-2 pb-6 text-[13px] text-muted-foreground">No issues found</p>
              ) : (
                <ScrollRegion label="Crawl issues table">
                  <table className="w-full min-w-[640px] text-[13px]">
                    <thead>
                      <tr className="border-b border-border">
                        <th className={th}>Severity</th>
                        <th className={th}>Issue</th>
                        <th className={th}>Page</th>
                        <th className={th}>Type</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-soft">
                      {issues.map((issue) => {
                        const details = issue.details as { howToFix?: string; kind?: string } | null;
                        return (
                          <tr key={issue.id} className="align-top">
                            <td className="px-4 py-3">
                              <SeverityChip severity={issue.severity} />
                            </td>
                            <td className="px-4 py-3">
                              <p className="text-text-strong">{issue.message}</p>
                              {details?.howToFix && (
                                <p className="mt-1 text-[12px] leading-[18px] text-muted-foreground">
                                  <span className="font-medium text-text">Fix: </span>
                                  {details.howToFix}
                                </p>
                              )}
                            </td>
                            <td className="max-w-[260px] truncate px-4 py-3 font-data text-[12px]" title={issue.url}>
                              {pathOf(issue.url)}
                            </td>
                            <td className="px-4 py-3 text-caption whitespace-nowrap text-muted-foreground">
                              {issueTypeLabel(issue.type)}
                              {details?.kind === "orphan" ? " · orphan" : ""}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {shownTotal > issues.length && (
                    <p className="border-t border-border bg-bg-soft px-4 py-3 text-[12px] text-muted-foreground">
                      Showing {issues.length} of {shownTotal} issues, most severe first
                    </p>
                  )}
                </ScrollRegion>
              )}
            </section>

            <section className="panel flex flex-col gap-2.5 self-start px-5 py-[18px]">
              <h2 className="text-[15px] leading-5 font-semibold">Internal links</h2>
              <div className="flex justify-between gap-3 text-[13px]">
                <span>Orphans (no inbound link)</span>
                <span className="font-data text-text-strong">{orphanCount}</span>
              </div>
              <div className="flex justify-between gap-3 text-[13px]">
                <span>Content score, average</span>
                <span className="font-data text-text-strong">{avgContentScore ?? "n/a"}</span>
              </div>
              <div className="flex justify-between gap-3 text-small">
                <span>noindex (not scored)</span>
                <span className="font-data text-text-strong">{noindexCount}</span>
              </div>
              {noindexCount > 0 && (
                <p className="text-caption text-muted-foreground">
                  Pages with a noindex meta robots tag or X-Robots-Tag header are crawled and their
                  links followed, but they do not count toward the health score or the issues.
                  Check the list for a noindex you did not mean to set.
                </p>
              )}
              <a href="#crawled-pages" className="text-link text-[13px]">
                See them in Crawled pages
              </a>
            </section>
          </div>

          <TagsPanels summary={tagSummary} hrefs={tagHrefs} />

          {robotsReport && <RobotsPanel report={robotsReport} />}
          {llmsTxtReport && <LlmsTxtPanel report={llmsTxtReport} />}

          {/* Crawled pages table (from AuditPage model) */}
          {pageStats.pages > 0 && (
            <section id="crawled-pages" className="scroll-mt-6">
              <div className="flex flex-col gap-1 px-1 pb-3">
                <h2 className="text-[15px] leading-5 font-semibold">Crawled pages</h2>
                <p className="text-[13px] text-muted-foreground">
                  {plural(pageStats.pages, "page")}, each stored with full metadata
                </p>
              </div>
              {/* Keyed: the warning's link is a soft navigation to this page, which must reset the filter. */}
              <CrawledPagesTable
                key={`${initialFilter}-${initialTags}`}
                rows={pageRows}
                initialFilter={initialFilter}
                initialTags={initialTags}
              />
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function plural(n: number, noun: string) {
  return `${n} ${n === 1 ? noun : `${noun}s`}`;
}

const th = tableClasses.th;

/** Labels a code cannot spell (JSON-LD, Open Graph, twitter:card). */
const TYPE_LABELS: Partial<Record<string, string>> = {
  INVALID_JSON_LD: "Invalid JSON-LD",
  MISSING_SITE_SCHEMA: "No site schema",
  INCOMPLETE_SCHEMA: "Incomplete schema",
  MISSING_OG_TAGS: "Missing OG tags",
  INVALID_OG_IMAGE: "OG image not usable",
  MISSING_TWITTER_CARD: "No twitter:card",
};

/** BROKEN_LINK reads "Broken link": a label in sentence case, not a code. */
function issueTypeLabel(type: string) {
  const label = TYPE_LABELS[type];
  if (label) return label;
  const words = type.replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function IssueFilterLink({ href, current, children }: { href: string; current: boolean; children: ReactNode }) {
  return current ? (
    <a href={href} aria-current="page" className="font-semibold text-text-strong">
      {children}
    </a>
  ) : (
    <a href={href} className="text-link">
      {children}
    </a>
  );
}

function pathOf(url: string) {
  try {
    const u = new URL(url);
    return u.pathname + u.search;
  } catch {
    return url;
  }
}

function SeverityChip({ severity }: { severity: string }) {
  return (
    <Pill tone={severity === "CRITICAL" ? "danger" : severity === "WARNING" ? "warning" : "neutral"}>
      {severity.charAt(0) + severity.slice(1).toLowerCase()}
    </Pill>
  );
}

function CountCard({
  label,
  n,
  note,
  tone,
}: {
  label: string;
  n: number;
  note: string;
  tone?: "danger" | "warning";
}) {
  return (
    <div className="panel flex flex-col gap-2.5 px-5 py-[18px]">
      <span className="text-[13px] leading-5 text-muted-foreground">{label}</span>
      <span
        className={cn(
          "font-data text-[30px] leading-9 font-medium",
          tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "text-text-strong"
        )}
      >
        {n}
      </span>
      <span className="text-[12px] leading-4 text-muted-foreground">{note}</span>
    </div>
  );
}

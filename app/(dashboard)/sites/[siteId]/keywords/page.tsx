import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { getTopKeywords } from "@/lib/seo-metrics";
import { getSiteHidden } from "@/lib/hidden-queries";
import { getDateRange } from "@/lib/date-utils";
import { HiddenQueriesNote } from "@/components/sites/hidden-queries-note";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { SyncButton } from "@/components/sites/sync-button";
import { CsvExportButton } from "@/components/ui/csv-export-button";
import { KeywordsTable } from "@/components/sites/keywords-table";
import { getPeriod } from "@/lib/period-server";
import { periodPhrase } from "@/lib/period";
import { siteMetadata } from "@/lib/page-title";

export const generateMetadata = siteMetadata("Keywords");

interface KeywordsPageProps {
  params: Promise<{ siteId: string }>;
}

export default async function KeywordsPage({ params }: KeywordsPageProps) {
  const session = await auth();
  const { siteId } = await params;

  const site = await db.site.findUnique({
    where: { id: siteId },
    select: { userId: true, domain: true },
  });

  if (!site || site.userId !== session?.user?.id) {
    redirect("/sites");
  }

  // Load a wide set so position/impression filters aren't capped to top-by-clicks.
  const days = await getPeriod();
  const [keywords, hidden] = await Promise.all([
    getTopKeywords(siteId, days, 1000),
    getSiteHidden(siteId, getDateRange(days)),
  ]);

  return (
    <div>
      <PageHeader
        title="Keywords"
        description={`Search Console queries with impressions in ${periodPhrase(days)}.`}
        slot={{ kind: "period", days }}
        reserveStatus
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <CsvExportButton siteId={siteId} type="keywords" />
            <SyncButton siteId={siteId} />
          </div>
        }
      />

      <HiddenQueriesNote figure={hidden.site} />

      {keywords.length === 0 ? (
        <EmptyState
          illustration="empty-keywords"
          title="No keywords yet"
          description="Sync Google Search Console to populate query-level performance."
        />
      ) : (
        <KeywordsTable keywords={keywords} />
      )}
    </div>
  );
}

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { getTopPages } from "@/lib/seo-metrics";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { SyncButton } from "@/components/sites/sync-button";
import { CsvExportButton } from "@/components/ui/csv-export-button";
import { PagesTable } from "@/components/sites/pages-table";
import { getPeriod } from "@/lib/period-server";
import { periodPhrase } from "@/lib/period";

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
  const pages = await getTopPages(siteId, days, 100);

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

      {pages.length === 0 ? (
        <EmptyState
          illustration="empty-pages"
          title="No pages yet"
          description="Sync GSC to pull page-level clicks, impressions, and positions."
        />
      ) : (
        <PagesTable
          domain={site.domain}
          rows={pages.map((p) => ({
            url: p.url,
            position: p.position,
            clicks: p.clicks,
            impressions: p.impressions,
            ctr: p.ctr,
          }))}
        />
      )}
    </div>
  );
}

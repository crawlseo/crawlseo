import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { IndexStatusTable } from "@/components/sites/index-status-table";
import { formatDay } from "@/lib/format";
import { cn } from "@/lib/utils";

interface Props {
  params: Promise<{ siteId: string }>;
}

export default async function IndexingPage({ params }: Props) {
  const session = await auth();
  const { siteId } = await params;

  const site = await db.site.findUnique({
    where: { id: siteId },
    select: { userId: true, gscProperty: true },
  });
  if (!site || site.userId !== session?.user?.id) redirect("/sites");

  const description = "Which of your sitemap's URLs Google has in its index, from Search Console's URL Inspection.";

  if (!site.gscProperty) {
    return (
      <div>
        <PageHeader title="Indexing" description={description} />
        <EmptyState
          illustration="empty-gsc-wait"
          title="No Search Console property"
          description="Index status comes from Search Console. Connect Google and choose a property for this site."
          actionLabel="Open Settings"
          actionHref="/settings"
        />
      </div>
    );
  }

  const rows = await db.indexStatus.findMany({
    where: { siteId },
    orderBy: [{ stateSince: "asc" }, { url: "asc" }],
  });

  if (rows.length === 0) {
    return (
      <div>
        <PageHeader title="Indexing" description={description} />
        <EmptyState
          illustration="empty-pages"
          title="Nothing inspected yet"
          description="A daily check asks Google about the URLs in your sitemap, up to a daily limit per site. The list comes from the latest crawl, so a site needs a crawl that found a sitemap; the first results appear after the next check."
        />
      </div>
    );
  }

  // PASS is indexed, any other verdict is not, no verdict is unknown.
  const rank = (verdict: string | null) => (verdict === null ? 1 : verdict === "PASS" ? 2 : 0);
  const count = (stateRank: number) => rows.filter((r) => rank(r.verdict) === stateRank).length;
  const lastInspectedAt = new Date(Math.max(...rows.map((r) => r.inspectedAt.getTime())));

  return (
    <div>
      <PageHeader
        title="Indexing"
        meta={`Last inspected ${formatDay(lastInspectedAt, { year: true, time: true })}`}
        description={description}
      />

      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          <CountCard label="Indexed" n={count(2)} note="On Google" />
          <CountCard label="Not indexed" n={count(0)} note="In your sitemap, not in Google's index" tone={count(0) > 0 ? "danger" : undefined} />
          <CountCard label="Unknown" n={count(1)} note="Google gave no verdict" />
        </div>

        <IndexStatusTable
          rows={rows.map((r) => ({
            url: r.url,
            stateRank: rank(r.verdict),
            reason: r.coverageState,
            lastCrawlTime: r.lastCrawlTime?.toISOString() ?? null,
            canonicalMismatch: Boolean(r.googleCanonical && r.userCanonical && r.googleCanonical !== r.userCanonical),
            inspectedAt: r.inspectedAt.toISOString(),
            stateSince: r.stateSince.toISOString(),
          }))}
        />
      </div>
    </div>
  );
}

function CountCard({ label, n, note, tone }: { label: string; n: number; note: string; tone?: "danger" }) {
  return (
    <div className="panel flex flex-col gap-2.5 px-5 py-[18px]">
      <span className="text-[13px] leading-5 text-muted-foreground">{label}</span>
      <span className={cn("font-data text-[30px] leading-9 font-medium", tone === "danger" ? "text-danger" : "text-text-strong")}>{n}</span>
      <span className="text-[12px] leading-4 text-muted-foreground">{note}</span>
    </div>
  );
}

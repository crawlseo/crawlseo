import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { VitalsButton, IndexCheckButton } from "@/components/sites/action-buttons";
import { VitalsTable } from "@/components/sites/vitals-table";
import { siteMetadata } from "@/lib/page-title";

export const generateMetadata = siteMetadata("Core Web Vitals");

interface Props {
  params: Promise<{ siteId: string }>;
}

export default async function VitalsPage({ params }: Props) {
  const session = await auth();
  const { siteId } = await params;

  const site = await db.site.findUnique({
    where: { id: siteId },
    select: { userId: true, domain: true },
  });
  if (!site || site.userId !== session?.user?.id) redirect("/sites");

  const reports = await db.vitalsReport.findMany({
    where: { siteId },
    orderBy: { date: "desc" },
    take: 40,
  });

  return (
    <div>
      <PageHeader
        title="Core Web Vitals"
        description="PageSpeed Insights lab data for your top pages. Set GOOGLE_PAGESPEED_KEY for a higher quota."
        slot={{ kind: "as-of", date: reports[0]?.date ?? null }}
        actions={<VitalsButton siteId={siteId} />}
      />

      {reports.length === 0 ? (
        <EmptyState
          illustration="empty-vitals"
          title="No vitals yet"
          description="Run a check on your top landing pages (mobile Lighthouse)."
        />
      ) : (
        <VitalsTable
          rows={reports.map((r) => ({
            id: r.id,
            url: r.url,
            perfScore: r.perfScore,
            lcp: r.lcp,
            cls: r.cls,
            inp: r.inp,
            ttfb: r.ttfb,
            date: r.date.toISOString(),
          }))}
        />
      )}

      <div className="panel mt-6 p-5">
        <h2 className="text-[15px] leading-5 font-semibold">Index coverage</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Live URL Inspection for top pages (uses your GSC OAuth token)
        </p>
        <IndexCheckButton siteId={siteId} />
      </div>
    </div>
  );
}

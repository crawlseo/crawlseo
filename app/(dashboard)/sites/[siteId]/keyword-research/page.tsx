import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { KeywordResearchClient } from "@/components/research/keyword-research-client";
import { marketSummary, resolveMarket } from "@/lib/dataforseo/market";
import { siteMetadata } from "@/lib/page-title";

export const generateMetadata = siteMetadata("Keyword research");

interface Props {
  params: Promise<{ siteId: string }>;
}

export default async function KeywordResearchPage({ params }: Props) {
  const session = await auth();
  const { siteId } = await params;

  const site = await db.site.findUnique({
    where: { id: siteId },
    select: { userId: true, domain: true, marketCountry: true, marketLanguage: true },
  });
  if (!site || site.userId !== session?.user?.id) redirect("/sites");

  const hasDataForSEO = !!(await db.apiKey.findUnique({
    where: { userId_provider: { userId: session.user.id, provider: "dataforseo" } },
    select: { id: true },
  }));

  return (
    <div>
      <PageHeader
        title="Keyword research"
        description="Keyword ideas with search volume, difficulty and CPC."
        // Read live from DataForSEO when you search.
        slot={{ kind: "as-of", date: new Date() }}
      />
      <KeywordResearchClient
        siteId={siteId}
        hasDataForSEO={hasDataForSEO}
        market={marketSummary(resolveMarket(site))}
      />
    </div>
  );
}

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { BacklinksClient } from "@/components/research/backlinks-client";
import { siteMetadata } from "@/lib/page-title";

export const generateMetadata = siteMetadata("Backlinks");

interface Props {
  params: Promise<{ siteId: string }>;
}

export default async function BacklinksPage({ params }: Props) {
  const session = await auth();
  const { siteId } = await params;

  const site = await db.site.findUnique({
    where: { id: siteId },
    select: { userId: true, domain: true },
  });
  if (!site || site.userId !== session?.user?.id) redirect("/sites");

  const hasDataForSEO = !!(await db.apiKey.findUnique({
    where: { userId_provider: { userId: session.user.id, provider: "dataforseo" } },
    select: { id: true },
  }));

  return (
    <div>
      <PageHeader
        title="Backlinks"
        description="Your backlink profile, referring domains and anchor text."
        // Read live from DataForSEO when you search.
        slot={{ kind: "as-of", date: new Date() }}
      />
      <BacklinksClient
        siteId={siteId}
        domain={site.domain}
        hasDataForSEO={hasDataForSEO}
      />
    </div>
  );
}

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  backlinksOverview,
  backlinksProfile,
} from "@/lib/dataforseo/client";

/** A link from one of the site's own pages to another site, found by the last crawl. Not a backlink. */
type OutboundLink = { sourceUrl: string; targetUrl: string; anchorText: string };

/**
 * Backlinks come only from the backlink provider (DataForSEO). The crawl
 * cannot see backlinks: it sees the links the site's own pages make to other
 * sites, which are returned apart as `outboundLinks`.
 *
 * - 200, source "dataforseo": the provider answered; `backlinks` may be empty,
 *   and then the provider has none for the domain.
 * - 200, source "none": no provider connected; `backlinks` is empty and says nothing.
 * - 502: a provider is connected but the request failed.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ siteId: string }> }
) {
  try {
    const session = await auth();
    const userId = session?.user?.id;
    if (!userId) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { siteId } = await params;
    const site = await db.site.findUnique({
      where: { id: siteId },
      select: { userId: true, domain: true },
    });
    if (!site || site.userId !== userId) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    const url = new URL(req.url);
    const limit = clampInt(url.searchParams.get("limit"), 50, 1, 500);
    const offset = clampInt(url.searchParams.get("offset"), 0, 0, 100_000);

    const provider = await db.apiKey.findUnique({
      where: { userId_provider: { userId, provider: "dataforseo" } },
      select: { encryptedLogin: true },
    });
    const connected = !!provider?.encryptedLogin;

    const outbound = await outboundLinks(siteId, limit, offset);

    if (!connected) {
      return Response.json({ source: "none", overview: null, backlinks: [], ...outbound });
    }

    const [overview, profile] = await Promise.all([
      backlinksOverview(userId, site.domain),
      backlinksProfile(userId, site.domain, limit, offset),
    ]);
    // The provider client answers null when the request failed. A first page
    // that is empty while the summary counts backlinks is a failed list request.
    const listFailed = profile === null || (offset === 0 && profile.length === 0 && (overview?.totalBacklinks ?? 0) > 0);
    if (overview === null || listFailed) {
      return Response.json(
        { error: "The backlink provider did not answer. Try again, or check the DataForSEO key in Settings.", ...outbound },
        { status: 502 }
      );
    }

    return Response.json({ source: "dataforseo", overview, backlinks: profile, ...outbound });
  } catch (error) {
    console.error("Backlinks error:", error);
    return Response.json({ error: "Backlinks fetch failed" }, { status: 500 });
  }
}

function clampInt(raw: string | null, fallback: number, min: number, max: number): number {
  const n = Number.parseInt(raw ?? "", 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

/** Links from the site's pages to other sites, from the latest completed crawl. `crawled` is false without one. */
async function outboundLinks(
  siteId: string,
  limit: number,
  offset: number
): Promise<{ crawled: boolean; outboundLinks: OutboundLink[] }> {
  const latestCrawl = await db.crawl.findFirst({
    where: { siteId, status: "COMPLETED" },
    orderBy: { finishedAt: "desc" },
    select: { id: true },
  });
  if (!latestCrawl) return { crawled: false, outboundLinks: [] };

  const links = await db.auditLink.findMany({
    where: { crawlId: latestCrawl.id, isInternal: false },
    orderBy: [{ sourceUrl: "asc" }, { targetUrl: "asc" }],
    take: limit,
    skip: offset,
    select: { sourceUrl: true, targetUrl: true, anchorText: true },
  });
  return {
    crawled: true,
    outboundLinks: links.map((l) => ({ sourceUrl: l.sourceUrl, targetUrl: l.targetUrl, anchorText: l.anchorText ?? "" })),
  };
}

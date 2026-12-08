import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { keywordResearch } from "@/lib/dataforseo/client";
import { marketSummary, resolveMarket } from "@/lib/dataforseo/market";
import { fetchSuggestions } from "@/lib/google/autocomplete";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ siteId: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { siteId } = await params;
    const site = await db.site.findUnique({
      where: { id: siteId },
      select: { userId: true, domain: true, marketCountry: true, marketLanguage: true },
    });
    if (!site || site.userId !== session.user.id) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    const url = new URL(req.url);
    const query = url.searchParams.get("q");
    if (!query) {
      return Response.json({ error: "Missing query parameter: q" }, { status: 400 });
    }

    // The numbers are for the site's market, and the response says which.
    const market = resolveMarket(site);
    const marketInfo = marketSummary(market);

    // Try DataForSEO first
    const dfResults = await keywordResearch(session.user.id, query, market);

    if (dfResults !== null) {
      return Response.json({
        source: "dataforseo",
        market: marketInfo,
        keywords: dfResults,
      });
    }

    // Fallback to Google Autocomplete, asked in the same language and country
    const suggestions = await fetchSuggestions(query, {
      language: market.languageCode,
      country: market.country,
    });
    return Response.json({
      source: "autocomplete",
      market: marketInfo,
      keywords: suggestions.map((s) => ({
        keyword: s,
        volume: null,
        difficulty: null,
        cpc: null,
        competition: null,
        trend: null,
      })),
    });
  } catch (error) {
    console.error("Keyword research error:", error);
    return Response.json(
      { error: "Keyword research failed" },
      { status: 500 }
    );
  }
}

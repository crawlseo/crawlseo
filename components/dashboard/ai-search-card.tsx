import { Card, CardHeader } from "@/components/ui/card";
import { Stat } from "@/components/ui/stat";
import { CloudHint } from "@/components/dashboard/cloud-hint";
import { getAiSearchSummary } from "@/lib/ai-search-metrics";
import { formatCtr } from "@/lib/seo-metrics";
import { periodPhrase, type PeriodDays } from "@/lib/period";

/** Off for the whole instance with CRAWLSEO_HIDE_CLOUD_HINT=true, or with the sidebar card's CRAWLSEO_HIDE_CLOUD_PROMO=true. */
export function cloudHintEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const on = (v: string | undefined) => v?.trim().toLowerCase() === "true";
  return !on(env.CRAWLSEO_HIDE_CLOUD_HINT) && !on(env.CRAWLSEO_HIDE_CLOUD_PROMO);
}

/**
 * Google's generative AI performance for the selected period: clicks,
 * impressions and CTR from AI Overviews and AI Mode in Search, with Discover
 * on its own line when it has any. Before the first AI sync of the property
 * the tiles show "nothing yet" instead of zeros.
 */
export async function AiSearchCard({ siteId, days }: { siteId: string; days: PeriodDays }) {
  const { web, discover, synced } = await getAiSearchSummary(siteId, days);
  const value = (text: string) => (synced ? text : null);

  return (
    <Card aria-labelledby="ai-search-title">
      <CardHeader
        title={<span id="ai-search-title">Google AI Overviews and AI Mode</span>}
        description={
          synced
            ? `Over ${periodPhrase(days)}, ${web.pages.toLocaleString()} ${web.pages === 1 ? "page" : "pages"} with AI impressions.`
            : "The first sync of AI data has not finished yet."
        }
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="AI clicks" value={value(web.clicks.toLocaleString())} />
        <Stat label="AI impressions" value={value(web.impressions.toLocaleString())} />
        <Stat label="AI CTR" value={value(formatCtr(web.ctr))} />
      </div>
      {synced && discover.impressions > 0 && (
        <p className="text-small text-text">
          Discover generative AI features:{" "}
          <span className="font-data">{discover.clicks.toLocaleString()}</span> clicks,{" "}
          <span className="font-data">{discover.impressions.toLocaleString()}</span> impressions.
        </p>
      )}
      <p className="text-caption text-muted-foreground">
        Per page only: Google gives no queries or positions for AI answers. The Gemini app is not included.
      </p>
      {cloudHintEnabled() && <CloudHint />}
    </Card>
  );
}

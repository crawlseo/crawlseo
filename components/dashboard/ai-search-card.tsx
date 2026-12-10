import { Card, CardHeader } from "@/components/ui/card";
import { Stat } from "@/components/ui/stat";
import { CloudHint } from "@/components/dashboard/cloud-hint";
import { aiCardHintEnabled } from "@/lib/cloud-hints";
import { getAiSearchSummary } from "@/lib/ai-search-metrics";
import { formatCtr } from "@/lib/seo-metrics";
import { periodPhrase, type PeriodDays } from "@/lib/period";

/**
 * Google's generative AI performance for the selected period: clicks,
 * impressions and CTR from AI Overviews and AI Mode in Search, with Discover
 * on its own line when it has any. Before the first AI sync of the property
 * the tiles show "nothing yet" instead of zeros. The crawlseo.cloud line at
 * the end is the empty-state wording while there is no AI data yet (not
 * synced, or no AI impressions in the period), and the card wording after.
 */
export async function AiSearchCard({ siteId, days }: { siteId: string; days: PeriodDays }) {
  const { web, discover, synced } = await getAiSearchSummary(siteId, days);
  const value = (text: string) => (synced ? text : null);
  const empty = !synced || (web.impressions === 0 && discover.impressions === 0);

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
      {aiCardHintEnabled() && <CloudHint empty={empty} />}
    </Card>
  );
}

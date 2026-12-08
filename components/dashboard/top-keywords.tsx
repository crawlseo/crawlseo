import Link from "next/link";
import { getTopKeywords } from "@/lib/seo-metrics";
import { PositionBadge, CtrCell, NumCell } from "@/components/ui/data-table";
import { tableClasses } from "@/components/ui/table";
import { ScrollRegion } from "@/components/ui/scroll-region";
import { cn } from "@/lib/utils";

interface TopKeywordsProps {
  siteId: string;
  days?: number;
  limit?: number;
}

const th = tableClasses.th;

export async function TopKeywords({ siteId, days = 28, limit = 10 }: TopKeywordsProps) {
  const topKeywords = await getTopKeywords(siteId, days, limit);

  return (
    <section className="panel overflow-hidden">
      <div className="flex items-baseline justify-between gap-3 px-4 pt-4 pb-2">
        <h2 className="text-section font-semibold text-text-strong">Top queries</h2>
        <Link href={`/sites/${siteId}/keywords`} className="text-link text-small">
          All keywords
        </Link>
      </div>

      {topKeywords.length === 0 ? (
        <div className="px-4 py-10 text-center text-small text-muted-foreground">
          No keyword data yet. Run a GSC sync.
        </div>
      ) : (
        <ScrollRegion label="Top keywords table">
          <table className={cn(tableClasses.table, "min-w-[520px]")}>
            <thead>
              <tr className={tableClasses.head}>
                <th className={`${th} text-left`}>Query</th>
                <th className={`${th} text-right`}>Clicks</th>
                <th className={`${th} text-right`}>Impr.</th>
                <th className={`${th} text-right`}>CTR</th>
                <th className={`${th} text-right`}>Pos.</th>
              </tr>
            </thead>
            <tbody className={tableClasses.body}>
              {topKeywords.map((keyword) => (
                <tr key={keyword.query} className={tableClasses.row}>
                  <td className="px-4 py-3 text-text-strong">{keyword.query}</td>
                  <td className="px-4 py-3 text-right">
                    <NumCell value={keyword.clicks} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <NumCell value={keyword.impressions} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <CtrCell ctr={keyword.ctr} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <PositionBadge position={keyword.position} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      )}
    </section>
  );
}

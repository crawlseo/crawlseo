import { formatShare, NOT_AVAILABLE_TEXT, type HiddenFigure } from "@/lib/hidden-queries-core";

/**
 * The line above the Keywords list: the list leaves out the queries Search
 * Console keeps private, and how many clicks those bring, so the list and
 * the totals on the Overview no longer look inconsistent.
 */
export function HiddenQueriesNote({ figure }: { figure: HiddenFigure }) {
  let detail: React.ReactNode;
  if (!figure.available) {
    detail = <>Their clicks: {NOT_AVAILABLE_TEXT.toLowerCase()}.</>;
  } else if (figure.share === null) {
    detail = <>No clicks in this period.</>;
  } else {
    detail = (
      <>
        They brought <span className="font-data text-text-strong">{figure.hiddenClicks.toLocaleString()}</span> of{" "}
        <span className="font-data">{figure.totalClicks.toLocaleString()}</span> clicks (
        <span className="font-data">{formatShare(figure.share)}</span>) in this period.
      </>
    );
  }
  return (
    <p className="mb-3 text-small text-muted-foreground">
      This list excludes hidden queries, which Search Console keeps private. {detail}
    </p>
  );
}

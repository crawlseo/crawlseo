import { cn } from "@/lib/utils";
import { formatDay } from "@/lib/format";
import { HeaderStatus } from "@/components/ui/header-status";
import { PeriodPicker } from "@/components/ui/period-picker";
import type { PeriodDays } from "@/lib/period";

/**
 * The fixed slot on the right of every page header, the same on every page. A page
 * whose data depends on a date range shows the period picker; every other page says
 * how fresh its data is. `date: null` is "No data yet".
 */
export type HeaderSlot = { kind: "period"; days: PeriodDays } | { kind: "as-of"; date: Date | string | null };

/**
 * The header block of every page (docs/design/system.md): the title, one line of
 * description and the fixed slot on the right. Under them, when a page has them: the
 * meta line, a row such as a set of filters, and the page's own actions.
 */
export function PageHeader({
  title,
  description,
  slot,
  meta,
  breadcrumb,
  actions,
  children,
  reserveStatus = false,
  className,
}: {
  title: React.ReactNode;
  /** One sentence under the title. */
  description?: React.ReactNode;
  /** Required: the period picker or the "Data as of" line. */
  slot: HeaderSlot;
  /** Small facts in mono uppercase under the description, e.g. "Crawl 6 Dec · 24 pages". */
  meta?: React.ReactNode;
  /** Where the page sits, above the title. */
  breadcrumb?: React.ReactNode;
  /** The page's buttons, in a row under the description; the right side is the slot's. */
  actions?: React.ReactNode;
  /** A row under the description, such as a set of filters. */
  children?: React.ReactNode;
  /** Always keep room for the status row, for headers whose actions report back (Sync GSC). */
  reserveStatus?: boolean;
  className?: string;
}) {
  return (
    <header data-page-header="" className={cn("mb-6", className)}>
      <HeaderStatus reserve={reserveStatus}>
        {breadcrumb && <div className="mb-1.5 text-small text-muted-foreground">{breadcrumb}</div>}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
          <div className="flex min-w-0 flex-col gap-1.5">
            <h1 className="text-page font-semibold break-words text-text-strong">{title}</h1>
            {description && <p className="max-w-copy text-body text-muted-foreground">{description}</p>}
          </div>
          <HeaderSlotView slot={slot} />
        </div>
        {(meta || children || actions) && (
          <div className="mt-4 flex flex-col gap-3">
            {meta && <p className="mono-label text-meta text-muted-foreground">{meta}</p>}
            {children && <div>{children}</div>}
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
          </div>
        )}
      </HeaderStatus>
    </header>
  );
}

/** The slot: same box, same place, on every page. */
function HeaderSlotView({ slot }: { slot: HeaderSlot }) {
  return (
    <div
      data-header-slot={slot.kind}
      className="flex h-9 shrink-0 items-center sm:min-w-56 sm:justify-end"
    >
      {slot.kind === "period" ? (
        <PeriodPicker value={slot.days} />
      ) : (
        <p className="text-small whitespace-nowrap text-muted-foreground">
          {slot.date ? (
            <>
              Data as of <span className="font-data text-text-strong">{formatDay(slot.date, { year: true })}</span>
            </>
          ) : (
            "No data yet"
          )}
        </p>
      )}
    </div>
  );
}

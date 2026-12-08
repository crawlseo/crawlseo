import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";

/**
 * One page layout. The shell centres the column at --container-page; a Page
 * puts the header block on top and spaces its sections by --spacing-section.
 */
export function Page({
  header,
  width = "page",
  children,
  className,
}: {
  /** The props of PageHeader: every page has the same header block. */
  header?: React.ComponentProps<typeof PageHeader>;
  /**
   * "page" is the shell's column (--container-page). "narrow" centres a one-task
   * page in --container-narrow (820 px), header included: Set up your sites.
   */
  width?: "page" | "narrow";
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex w-full flex-col", width === "narrow" && "mx-auto max-w-narrow", className)}>
      {header && <PageHeader {...header} />}
      <div className="flex flex-col gap-section">{children}</div>
    </div>
  );
}

/** A titled block inside a page that is not itself a card (a grid of cards, a list). */
export function Section({
  title,
  description,
  actions,
  label,
  children,
  className,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  /** Accessible name when there is no visible title. */
  label?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section aria-label={label} className={cn("flex flex-col gap-stack", className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
          <div className="flex min-w-0 flex-col gap-0.5">
            {title && <h2 className="text-section font-semibold text-text-strong">{title}</h2>}
            {description && <p className="text-small text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

import Link from "next/link";
import { CircleDashedIcon, type IconComponent } from "@/components/icons";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

/** Static files in public/illustrations/empty/; kept out of the JS bundle on purpose. */
export const EMPTY_ILLUSTRATION_DIR = "/illustrations/empty";

/** A bare name ("empty-sites" or "empty-sites.svg") resolves to the illustration folder; a path starting with "/" is used as is. */
export function illustrationSrc(illustration: string): string {
  if (illustration.startsWith("/")) return illustration;
  return `${EMPTY_ILLUSTRATION_DIR}/${illustration.replace(/\.svg$/, "")}.svg`;
}

/**
 * The one empty state: an icon or illustration, a title, one sentence, and at
 * most one action. `compact` is the form inside a card or under a table.
 */
export function EmptyState({
  title,
  description,
  actionLabel,
  actionHref,
  action,
  icon: Icon = CircleDashedIcon,
  illustration,
  compact = false,
  className,
}: {
  title: string;
  description: React.ReactNode;
  actionLabel?: string;
  actionHref?: string;
  /** A control in place of the link, such as a button that opens a dialog. */
  action?: React.ReactNode;
  icon?: IconComponent;
  /** Illustration file name or path; replaces the icon when set. */
  illustration?: string;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center text-center",
        compact ? "px-4 py-8" : "rounded-xl border border-border bg-surface-panel px-6 py-14",
        className
      )}
    >
      {illustration && !compact ? (
        // A plain <img>: a decorative static SVG needs no next/image optimisation.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={illustrationSrc(illustration)}
          alt=""
          aria-hidden
          width={160}
          height={116}
          loading="lazy"
          decoding="async"
          className="mb-4 h-[116px] w-40"
        />
      ) : (
        <Icon size={32} className="mb-4 text-muted-foreground" />
      )}
      <h3 className="text-section font-semibold text-text-strong">{title}</h3>
      <p className="mt-1 max-w-md text-small text-muted-foreground">{description}</p>
      {action ? (
        <div className="mt-5 flex justify-center">{action}</div>
      ) : (
        actionLabel &&
        actionHref && (
          <Link href={actionHref} className={cn(buttonVariants({ variant: "primary" }), "mt-5")}>
            {actionLabel}
          </Link>
        )
      )}
    </div>
  );
}

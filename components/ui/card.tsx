import { cn } from "@/lib/utils";

const VARIANT = {
  /** A white panel with a 1px border: the default surface for content. */
  default: "border border-border bg-surface-panel",
  /** A well inside a panel: code, a sub-tile. No border. */
  inset: "bg-surface-inset",
  /** Nothing here yet, or not measured: a dashed outline, never a fill. */
  dashed: "border border-dashed border-line-strong bg-transparent",
} as const;

export type CardVariant = keyof typeof VARIANT;

/** The one card. `padded={false}` for a card that holds a table edge to edge. */
export function Card({
  as: Tag = "section",
  variant = "default",
  padded = true,
  className,
  children,
  ...rest
}: {
  as?: "section" | "div" | "article" | "li";
  variant?: CardVariant;
  padded?: boolean;
  className?: string;
  children: React.ReactNode;
} & Omit<React.HTMLAttributes<HTMLElement>, "className" | "children">) {
  return (
    <Tag
      className={cn(
        "flex min-w-0 flex-col gap-stack text-card-foreground",
        variant === "inset" ? "rounded-lg" : "rounded-xl",
        VARIANT[variant],
        padded && (variant === "inset" ? "px-4 py-3" : "p-card"),
        className
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}

/** Title row of a card: section title, an optional line under it, actions on the right. */
export function CardHeader({
  title,
  description,
  meta,
  actions,
  className,
  as: Heading = "h2",
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** A count or date beside the title, in mono uppercase. */
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  as?: "h2" | "h3" | "p";
}) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-x-4 gap-y-2", className)}>
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <Heading className="text-section font-semibold text-text-strong">{title}</Heading>
          {meta && <span className="mono-label text-meta text-muted-foreground">{meta}</span>}
        </div>
        {description && <p className="max-w-copy text-small text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

import { AlertCircleIcon, AlertIcon, type IconComponent, InfoIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

export type BannerTone = "brand" | "info" | "warning" | "danger";

const TONE: Record<BannerTone, { box: string; icon: IconComponent }> = {
  brand: { box: "border-brand-200 bg-brand-50 text-brand-800", icon: InfoIcon },
  info: { box: "border-border bg-surface-panel text-text", icon: InfoIcon },
  warning: { box: "border-warning/25 bg-warning-bg text-warning", icon: AlertIcon },
  danger: { box: "border-danger/25 bg-danger-bg text-danger", icon: AlertCircleIcon },
};

/**
 * A one-line message with an optional action on the right. `strip` is the
 * full-width form above the page (the shell); otherwise a rounded box.
 */
export function Banner({
  tone = "info",
  strip = false,
  action,
  role = "status",
  children,
  className,
}: {
  tone?: BannerTone;
  /** "alert" for something that needs a look now; "status" otherwise. */
  role?: "status" | "alert";
  strip?: boolean;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  const { box, icon: Icon } = TONE[tone];
  return (
    <div
      role={role}
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-2 text-small",
        strip ? "border-b px-5 py-2.5 md:px-10" : "rounded-lg border px-4 py-3",
        box,
        className
      )}
    >
      <Icon />
      <div className="min-w-0 flex-[1_1_320px]">{children}</div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}

"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";

/** The track and thumb, shared by Switch and SwitchLink. */
function Track({ checked, disabled }: { checked: boolean; disabled?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors",
        checked ? "bg-success" : "bg-text-soft",
        disabled && "opacity-50"
      )}
    >
      <span
        className={cn(
          "size-4 rounded-full bg-surface-panel shadow-atom-1 transition-transform",
          checked ? "translate-x-[18px]" : "translate-x-0.5"
        )}
      />
    </span>
  );
}

/** An on/off setting that changes here and now. Label it; the label is clickable. */
export function Switch({
  checked,
  onCheckedChange,
  label,
  description,
  disabled,
  className,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: React.ReactNode;
  description?: React.ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "inline-flex items-center gap-2.5 rounded-md text-left text-small text-text-strong outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed",
        className
      )}
    >
      <Track checked={checked} disabled={disabled} />
      <span className="flex flex-col">
        <span className="font-medium">{label}</span>
        {description && <span className="text-caption text-muted-foreground">{description}</span>}
      </span>
    </button>
  );
}

/**
 * A state shown as a switch whose change happens on another page. The link's
 * name is its visible text followed by the state ("Alerts 2 rules, on"), so
 * voice users can say what they see; `title` says where it goes.
 */
export function SwitchLink({
  href,
  checked,
  label,
  detail,
  title,
  className,
}: {
  href: string;
  checked: boolean;
  label: React.ReactNode;
  /** Shown after the label, e.g. "2 rules". */
  detail?: React.ReactNode;
  /** Where the link goes, shown as a tooltip. */
  title: string;
  className?: string;
}) {
  return (
    <Link
      href={href}
      title={title}
      className={cn(
        "inline-flex h-9 items-center gap-2 rounded-md text-small text-text-strong no-underline outline-none transition-colors hover:text-text focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        className
      )}
    >
      <Track checked={checked} />
      <span className="font-medium">{label}</span>
      {detail && <span className="text-muted-foreground">{detail}</span>}
      <span className="sr-only">{checked ? ", on" : ", off"}</span>
    </Link>
  );
}

/** The same switch, not clickable: a state that cannot change from here. */
export function SwitchState({
  checked,
  label,
  detail,
  className,
}: {
  checked: boolean;
  label: React.ReactNode;
  detail?: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-9 items-center gap-2 text-small text-muted-foreground",
        className
      )}
    >
      <Track checked={checked} disabled />
      <span className="font-medium">{label}</span>
      {detail && <span>{detail}</span>}
    </span>
  );
}

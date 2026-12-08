import type { ReactNode, SVGProps } from "react";

import { cn } from "@/lib/utils";

/**
 * IconMCP icons (MIT, see LICENSE in this folder), vendored as React components.
 * Every icon is drawn on the library's 16-unit grid and renders through this one wrapper, so size,
 * stroke, caps and colour are the same across the app: 16 px inline, 32 px only for empty-state
 * illustrations, a 1.25 px stroke at both sizes, and currentColor.
 */
export type IconSize = 16 | 32;

export type IconProps = Omit<
  SVGProps<SVGSVGElement>,
  "children" | "width" | "height" | "viewBox" | "fill" | "stroke" | "strokeWidth" | "strokeLinecap" | "strokeLinejoin"
> & {
  size?: IconSize;
};

export type IconComponent = (props: IconProps) => ReactNode;

/** 1.25 px on screen whatever the size: the 16-unit viewBox scales the stroke with the icon. */
const STROKE_PX = 1.25;

export function Icon({ size = 16, className, children, ...props }: IconProps & { children: ReactNode }) {
  const labelled = props["aria-label"] !== undefined || props["aria-labelledby"] !== undefined;
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={(STROKE_PX * 16) / size}
      strokeLinecap="round"
      strokeLinejoin="round"
      data-slot="icon"
      aria-hidden={labelled ? undefined : true}
      role={labelled ? "img" : undefined}
      focusable="false"
      className={cn("shrink-0", className)}
      {...props}
    >
      {children}
    </svg>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * A box that scrolls sideways: wide tables and code. It is a named region, and
 * while its content is wider than the box it is also a Tab stop, so keyboard
 * users can focus it and scroll with the arrow keys (WCAG 2.1.1). When nothing
 * overflows it adds no Tab stop. Every overflow-x-auto wrapper uses this.
 */
export function ScrollRegion({
  label,
  className,
  children,
}: {
  /** What the box holds, e.g. "Keywords table". Read out when it is focused. */
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrollable, setScrollable] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setScrollable(el.scrollWidth > el.clientWidth + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      role="region"
      aria-label={label}
      tabIndex={scrollable ? 0 : undefined}
      className={cn("overflow-x-auto focus-visible:-outline-offset-2", className)}
    >
      {children}
    </div>
  );
}

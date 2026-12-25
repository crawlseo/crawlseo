"use client";

import { Fragment } from "react";
import { Popover } from "@base-ui/react/popover";
import { Tooltip } from "@base-ui/react/tooltip";
import { InfoIcon } from "@/components/icons";

// One tooltip and one popover serve every row: a table can hold hundreds.
const tooltip = Tooltip.createHandle<string>();
const popover = Popover.createHandle<string>();

const POSITIONER_CLASS = "isolate z-50 outline-none";
const POPUP_CLASS =
  "max-w-[min(32rem,calc(100vw-2rem))] rounded-md border border-border bg-popover px-3 py-2 font-data text-[12px] leading-5 wrap-anywhere text-popover-foreground shadow-[var(--shadow-3)] outline-none";

/**
 * A link to a page that shows a short label. The full address opens above it
 * on hover and on keyboard focus. A finger can do neither, so touch screens
 * get a button next to the link. Needs one PageAddressPopups on the page.
 */
export function PageAddress({ href, label }: { href: string; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <Tooltip.Trigger
        handle={tooltip}
        payload={href}
        delay={200}
        closeOnClick={false}
        render={
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={href}
            className="text-link font-data text-[12px] wrap-anywhere"
          />
        }
      >
        {/* Long paths break after a slash first, then anywhere. */}
        {label.split(/(?<=\/)/).map((part, i) => (
          <Fragment key={i}>
            {i > 0 && <wbr />}
            {part}
          </Fragment>
        ))}
      </Tooltip.Trigger>
      <Popover.Trigger
        handle={popover}
        payload={href}
        aria-label={`Full address of ${label}`}
        className="hidden size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground any-pointer-coarse:inline-flex"
      >
        <InfoIcon aria-hidden />
      </Popover.Trigger>
    </span>
  );
}

/** The two popups the PageAddress links of a page share. */
export function PageAddressPopups() {
  return (
    <>
      <Tooltip.Root handle={tooltip}>
        {({ payload }) => (
          <Tooltip.Portal>
            <Tooltip.Positioner side="top" align="start" sideOffset={6} className={POSITIONER_CLASS}>
              <Tooltip.Popup className={POPUP_CLASS}>{payload}</Tooltip.Popup>
            </Tooltip.Positioner>
          </Tooltip.Portal>
        )}
      </Tooltip.Root>
      <Popover.Root handle={popover}>
        {({ payload }) => (
          <Popover.Portal>
            <Popover.Positioner side="top" align="start" sideOffset={6} className={POSITIONER_CLASS}>
              <Popover.Popup aria-label="Full address" className={POPUP_CLASS}>
                {payload}
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        )}
      </Popover.Root>
    </>
  );
}

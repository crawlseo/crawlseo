import { cn } from "@/lib/utils";
import { ScrollRegion } from "@/components/ui/scroll-region";

/**
 * The one table. Use the components below, or the class names in `tableClasses`
 * where a table is built by hand (sortable headers, rows from a map). Headers
 * are Inter 12px in sentence case; numbers go in font-data, right aligned.
 */
export const tableClasses = {
  table: "w-full text-small",
  head: "border-b border-border",
  th: "px-4 py-2.5 text-left text-caption font-medium whitespace-nowrap text-muted-foreground",
  body: "divide-y divide-border-soft",
  row: "transition-colors hover:bg-surface-hover/60",
  td: "px-4 py-3 align-middle text-text",
  /** Footer strip under a table. */
  footer: "border-t border-border bg-surface-inset px-4 py-3 text-caption text-muted-foreground",
} as const;

/**
 * The scroll box: a table never makes the page scroll sideways. `label` names
 * the box for screen readers and keyboard users (see ScrollRegion).
 */
export function Table({
  className,
  minWidth,
  label,
  children,
  ...rest
}: React.TableHTMLAttributes<HTMLTableElement> & { minWidth?: number; label: string }) {
  return (
    <ScrollRegion label={label}>
      <table className={cn(tableClasses.table, className)} style={minWidth ? { minWidth } : undefined} {...rest}>
        {children}
      </table>
    </ScrollRegion>
  );
}

export function TableHead({ className, children, ...rest }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <thead className={cn(tableClasses.head, className)} {...rest}>
      {children}
    </thead>
  );
}

export function TableBody({ className, children, ...rest }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <tbody className={cn(tableClasses.body, className)} {...rest}>
      {children}
    </tbody>
  );
}

export function TableRow({ className, children, ...rest }: React.HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr className={cn(tableClasses.row, className)} {...rest}>
      {children}
    </tr>
  );
}

export function TableHeaderCell({
  className,
  align = "left",
  children,
  ...rest
}: React.ThHTMLAttributes<HTMLTableCellElement> & { align?: "left" | "right" }) {
  return (
    <th className={cn(tableClasses.th, align === "right" && "text-right", className)} {...rest}>
      {children}
    </th>
  );
}

export function TableCell({
  className,
  align = "left",
  numeric = false,
  children,
  ...rest
}: React.TdHTMLAttributes<HTMLTableCellElement> & { align?: "left" | "right"; numeric?: boolean }) {
  return (
    <td
      className={cn(tableClasses.td, (align === "right" || numeric) && "text-right", numeric && "font-data", className)}
      {...rest}
    >
      {children}
    </td>
  );
}

export function TableFooter({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn(tableClasses.footer, className)}>{children}</div>;
}

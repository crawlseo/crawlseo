import Link from "next/link";
import { Banner } from "@/components/ui/banner";
import type { NoindexWarning } from "@/lib/crawler/noindex-warning";

/**
 * The latest crawl's fetched pages are (nearly) all noindex. Its score and
 * issue count leave those pages out, so they would look healthy without this.
 */
export function NoindexWarningNotice({ warning, href }: { warning: NoindexWarning; href: string }) {
  return (
    <Banner tone="warning" role="alert">
      <p className="font-medium text-text-strong">{warning.message}</p>
      <p className="text-muted-foreground">
        noindex pages are not scored, so the health score and the issue count leave them out.{" "}
        <Link href={href} className="text-link">
          See the noindex pages
        </Link>
      </p>
    </Banner>
  );
}

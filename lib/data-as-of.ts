import { db } from "@/lib/db";

/**
 * How fresh a page's data is, for the "Data as of" slot of the page header
 * (components/ui/page-header.tsx). null when nothing is stored yet.
 */
export const dataAsOf = {
  /** The newest day of Search Console data. */
  async gsc(siteId: string): Promise<Date | null> {
    const row = await db.page.aggregate({ where: { siteId }, _max: { date: true } });
    return row._max.date ?? null;
  },
  /** When the newest completed crawl finished. */
  async crawl(siteId: string): Promise<Date | null> {
    const row = await db.crawl.findFirst({
      where: { siteId, status: "COMPLETED" },
      orderBy: { finishedAt: "desc" },
      select: { finishedAt: true },
    });
    return row?.finishedAt ?? null;
  },
  /** The newest PageSpeed report. */
  async vitals(siteId: string): Promise<Date | null> {
    const row = await db.vitalsReport.aggregate({ where: { siteId }, _max: { date: true } });
    return row._max.date ?? null;
  },
};

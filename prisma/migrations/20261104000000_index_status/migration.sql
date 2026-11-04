-- Google's index status per URL (latest inspection) and the changes between inspections.
-- CreateTable
CREATE TABLE "IndexStatus" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "verdict" TEXT,
    "coverageState" TEXT,
    "indexingState" TEXT,
    "lastCrawlTime" TIMESTAMP(3),
    "pageFetchState" TEXT,
    "robotsTxtState" TEXT,
    "googleCanonical" TEXT,
    "userCanonical" TEXT,
    "inspectedAt" TIMESTAMP(3) NOT NULL,
    "stateSince" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IndexStatus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IndexStatusChange" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "fromVerdict" TEXT,
    "fromCoverageState" TEXT,
    "toVerdict" TEXT,
    "toCoverageState" TEXT,
    "observedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IndexStatusChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteSitemap" (
    "siteId" TEXT NOT NULL,
    "urls" JSONB NOT NULL,
    "readAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteSitemap_pkey" PRIMARY KEY ("siteId")
);

-- CreateIndex
CREATE INDEX "IndexStatus_siteId_inspectedAt_idx" ON "IndexStatus"("siteId", "inspectedAt");

-- CreateIndex
CREATE UNIQUE INDEX "IndexStatus_siteId_url_key" ON "IndexStatus"("siteId", "url");

-- CreateIndex
CREATE INDEX "IndexStatusChange_siteId_observedAt_idx" ON "IndexStatusChange"("siteId", "observedAt");

-- AddForeignKey
ALTER TABLE "IndexStatus" ADD CONSTRAINT "IndexStatus_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IndexStatusChange" ADD CONSTRAINT "IndexStatusChange_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteSitemap" ADD CONSTRAINT "SiteSitemap_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Search Console property totals per day and a record per sync run (OSS-R2). Additive only: no existing table or column changes.
-- CreateTable
CREATE TABLE "GscDailyTotal" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "property" TEXT NOT NULL,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "ctr" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "position" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "importId" TEXT,
    "pagesTruncated" BOOLEAN NOT NULL DEFAULT false,
    "keywordsTruncated" BOOLEAN NOT NULL DEFAULT false,
    "detailImportedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GscDailyTotal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GscImport" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "property" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "backfill" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'running',
    "daysFetched" INTEGER NOT NULL DEFAULT 0,
    "daysEmpty" INTEGER NOT NULL DEFAULT 0,
    "daysWritten" INTEGER NOT NULL DEFAULT 0,
    "daysTruncated" INTEGER NOT NULL DEFAULT 0,
    "daysFailed" INTEGER NOT NULL DEFAULT 0,
    "rowsFetched" INTEGER NOT NULL DEFAULT 0,
    "rowsWritten" INTEGER NOT NULL DEFAULT 0,
    "rowsRejected" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "GscImport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GscDailyTotal_siteId_date_key" ON "GscDailyTotal"("siteId", "date");

-- CreateIndex
CREATE INDEX "GscImport_siteId_startedAt_idx" ON "GscImport"("siteId", "startedAt");

-- AddForeignKey
ALTER TABLE "GscDailyTotal" ADD CONSTRAINT "GscDailyTotal_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GscDailyTotal" ADD CONSTRAINT "GscDailyTotal_importId_fkey" FOREIGN KEY ("importId") REFERENCES "GscImport"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GscImport" ADD CONSTRAINT "GscImport_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;


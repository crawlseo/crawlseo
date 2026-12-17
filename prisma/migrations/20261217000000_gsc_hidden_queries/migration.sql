-- Hidden (anonymised) queries (OSS-R4). Additive only: new nullable or defaulted columns and new tables, no existing column changes.
-- AlterTable
ALTER TABLE "GscDailyTotal" ADD COLUMN "queryClicks" INTEGER,
ADD COLUMN "queryImpressions" INTEGER,
ADD COLUMN "pagesComplete" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "slicesComplete" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "GscImport" ADD COLUMN "queryComplete" BOOLEAN,
ADD COLUMN "queryDaysIncomplete" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "slicesComplete" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "GscQuerySlice" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "dimension" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "impressions" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "GscQuerySlice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GscDimensionTotal" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "dimension" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "impressions" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "GscDimensionTotal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GscQuerySlice_siteId_dimension_date_idx" ON "GscQuerySlice"("siteId", "dimension", "date");

-- CreateIndex
CREATE UNIQUE INDEX "GscQuerySlice_siteId_date_dimension_key_key" ON "GscQuerySlice"("siteId", "date", "dimension", "key");

-- CreateIndex
CREATE INDEX "GscDimensionTotal_siteId_dimension_date_idx" ON "GscDimensionTotal"("siteId", "dimension", "date");

-- CreateIndex
CREATE UNIQUE INDEX "GscDimensionTotal_siteId_date_dimension_key_key" ON "GscDimensionTotal"("siteId", "date", "dimension", "key");

-- AddForeignKey
ALTER TABLE "GscQuerySlice" ADD CONSTRAINT "GscQuerySlice_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GscDimensionTotal" ADD CONSTRAINT "GscDimensionTotal_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

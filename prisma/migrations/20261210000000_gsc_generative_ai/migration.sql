-- Google's generative AI performance (searchanalytics.query, scope generativeAi) per page and per day. Additive only.
-- AlterTable
ALTER TABLE "Site" ADD COLUMN     "aiSearchBackfilledFor" TEXT;

-- CreateTable
CREATE TABLE "AiSearchPage" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "searchType" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "impressions" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AiSearchPage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiSearchDaily" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "searchType" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "impressions" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AiSearchDaily_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiSearchPage_siteId_searchType_date_idx" ON "AiSearchPage"("siteId", "searchType", "date");

-- CreateIndex
CREATE UNIQUE INDEX "AiSearchPage_siteId_searchType_url_date_key" ON "AiSearchPage"("siteId", "searchType", "url", "date");

-- CreateIndex
CREATE UNIQUE INDEX "AiSearchDaily_siteId_searchType_date_key" ON "AiSearchDaily"("siteId", "searchType", "date");

-- AddForeignKey
ALTER TABLE "AiSearchPage" ADD CONSTRAINT "AiSearchPage_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiSearchDaily" ADD CONSTRAINT "AiSearchDaily_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;


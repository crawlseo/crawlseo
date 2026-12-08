-- AlterTable: the market DataForSEO is asked about, per site. Both nullable:
-- an existing site keeps null and resolves to the default, United States / English.
ALTER TABLE "Site" ADD COLUMN     "marketCountry" TEXT,
ADD COLUMN     "marketLanguage" TEXT;

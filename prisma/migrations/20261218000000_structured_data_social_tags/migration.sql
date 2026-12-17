-- AlterEnum: issue types of the structured data and social tag checks
ALTER TYPE "IssueType" ADD VALUE 'INVALID_JSON_LD';
ALTER TYPE "IssueType" ADD VALUE 'MISSING_SITE_SCHEMA';
ALTER TYPE "IssueType" ADD VALUE 'INCOMPLETE_SCHEMA';
ALTER TYPE "IssueType" ADD VALUE 'MISSING_OG_TAGS';
ALTER TYPE "IssueType" ADD VALUE 'INVALID_OG_IMAGE';
ALTER TYPE "IssueType" ADD VALUE 'MISSING_TWITTER_CARD';

-- AlterTable: what each crawled page carries, null or empty on older crawls
ALTER TABLE "AuditPage" ADD COLUMN "schemaTypes" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "AuditPage" ADD COLUMN "structuredData" JSONB;
ALTER TABLE "AuditPage" ADD COLUMN "socialTags" JSONB;

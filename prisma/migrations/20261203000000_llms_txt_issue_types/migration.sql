-- AlterEnum: issue types of the llms.txt check, all reported as INFO
ALTER TYPE "IssueType" ADD VALUE 'LLMS_TXT_INVALID';
ALTER TYPE "IssueType" ADD VALUE 'LLMS_TXT_INCOMPLETE';
ALTER TYPE "IssueType" ADD VALUE 'LLMS_FULL_DUPLICATE';

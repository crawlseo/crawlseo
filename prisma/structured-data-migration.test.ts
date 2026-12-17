import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";

// Runs the real migration chain in an in-process Postgres (PGlite): a page
// crawled before the structured data migration keeps working, reads as not
// checked (no schema types, no tags), and the new issue types exist.

const MIGRATIONS_DIR = join(__dirname, "migrations");
const MIGRATION = "20261218000000_structured_data_social_tags";

const all = readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();
const sql = (name: string) => readFileSync(join(MIGRATIONS_DIR, name, "migration.sql"), "utf8");

describe(`${MIGRATION} migration`, () => {
  it("is the newest migration in the chain", () => {
    expect(all.at(-1)).toBe(MIGRATION);
  });

  it("is additive only: new enum values and new nullable or defaulted columns", () => {
    const statements = sql(MIGRATION)
      .split(";")
      .map((s) => s.replace(/--.*$/gm, "").trim())
      .filter(Boolean);
    expect(statements).toHaveLength(9);
    for (const s of statements) {
      expect(s, s).toMatch(/^(ALTER TYPE "IssueType" ADD VALUE '[A-Z_]+'|ALTER TABLE "AuditPage" ADD COLUMN "\w+" (JSONB|TEXT\[\] DEFAULT ARRAY\[\]::TEXT\[\]))$/);
    }
  });

  it("leaves older crawled pages unread for tags, and the new issue types can be stored", async () => {
    const db = new PGlite();
    for (const name of all.filter((n) => n < MIGRATION)) await db.exec(sql(name));
    await db.query(`INSERT INTO "User" ("id", "email", "updatedAt") VALUES ('u1', 'u1@test', now())`);
    await db.query(`INSERT INTO "Site" ("id", "userId", "domain", "updatedAt") VALUES ('s1', 'u1', 'old.example', now())`);
    await db.query(`INSERT INTO "Crawl" ("id", "siteId", "status") VALUES ('c1', 's1', 'COMPLETED')`);
    await db.query(`INSERT INTO "AuditPage" ("id", "crawlId", "url", "statusCode") VALUES ('p1', 'c1', 'https://old.example/', 200)`);

    await db.exec(sql(MIGRATION));

    const { rows } = await db.query<{ schemaTypes: string[]; structuredData: unknown; socialTags: unknown }>(
      `SELECT "schemaTypes", "structuredData", "socialTags" FROM "AuditPage" WHERE "id" = 'p1'`
    );
    expect(rows[0]).toEqual({ schemaTypes: [], structuredData: null, socialTags: null });

    await db.query(
      `INSERT INTO "CrawlIssue" ("id", "crawlId", "url", "type", "severity", "message") VALUES
       ('i1', 'c1', 'https://old.example/', 'INVALID_JSON_LD', 'WARNING', 'm'),
       ('i2', 'c1', 'https://old.example/', 'MISSING_TWITTER_CARD', 'INFO', 'm')`
    );
    await db.close();
  });
});

import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

// The hidden queries migration (OSS-R4) on the real chain (PGlite): it only
// adds columns with a default or null, tables, indexes and foreign keys, and
// data stored before it stays as it was.

const MIGRATIONS_DIR = join(__dirname, "migrations");
const HIDDEN = "20261217000000_gsc_hidden_queries";

const all = readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();
const earlier = all.filter((name) => name < HIDDEN);
const sql = (name: string) => readFileSync(join(MIGRATIONS_DIR, name, "migration.sql"), "utf8");

let db: PGlite;

describe(`${HIDDEN} migration`, () => {
  beforeEach(async () => {
    db = new PGlite();
    for (const name of earlier) await db.exec(sql(name));
    await db.query(`INSERT INTO "User" ("id", "email", "updatedAt") VALUES ('u1', 'u1@test', now())`);
    await db.query(`INSERT INTO "Site" ("id", "userId", "domain", "gscProperty", "updatedAt") VALUES ('s1', 'u1', 'a.example', 'sc-domain:a.example', now())`);
    await db.query(`INSERT INTO "GscImport" ("id", "siteId", "property", "startDate", "endDate", "status") VALUES ('i1', 's1', 'sc-domain:a.example', '2026-06-01', '2026-12-01', 'complete')`);
    await db.query(`INSERT INTO "GscDailyTotal" ("id", "siteId", "date", "property", "clicks", "impressions", "importId", "updatedAt") VALUES ('t1', 's1', '2026-12-01', 'sc-domain:a.example', 9, 90, 'i1', now())`);
  });

  it("is the newest migration in the chain", () => {
    expect(all.at(-1)).toBe(HIDDEN);
  });

  it("is additive only: no drop, rename, alter of a column, update or delete", () => {
    const statements = sql(HIDDEN)
      .split(";")
      .map((s) => s.replace(/--.*$/gm, "").trim())
      .filter(Boolean);
    expect(statements.length).toBeGreaterThan(0);
    for (const s of statements) {
      expect(s, s).toMatch(
        /^(CREATE TABLE|CREATE (UNIQUE )?INDEX|ALTER TABLE "(GscDailyTotal|GscImport)" ADD COLUMN|ALTER TABLE "(GscQuerySlice|GscDimensionTotal)" ADD CONSTRAINT)/
      );
      // Every added column is nullable or has a default, so existing rows need nothing.
      for (const col of s.matchAll(/ADD COLUMN "\w+" ([^,]+)/g)) {
        expect(col[1], s).toMatch(/^(INTEGER|BOOLEAN)( NOT NULL DEFAULT \w+)?$/);
      }
      const body = s.replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL|RESTRICT|NO ACTION)/g, "");
      expect(body, s).not.toMatch(/\b(DROP|RENAME|DELETE|UPDATE|TRUNCATE|ALTER COLUMN)\b/);
    }
  });

  it("keeps existing rows: their query sums are unknown, not zero", async () => {
    await db.exec(sql(HIDDEN));
    expect((await db.query(`SELECT "clicks", "queryClicks", "pagesComplete", "slicesComplete" FROM "GscDailyTotal" WHERE "id" = 't1'`)).rows).toEqual([
      { clicks: 9, queryClicks: null, pagesComplete: false, slicesComplete: false },
    ]);
    // An import from before the upgrade did not record query completeness.
    expect((await db.query(`SELECT "status", "queryComplete" FROM "GscImport" WHERE "id" = 'i1'`)).rows).toEqual([
      { status: "complete", queryComplete: null },
    ]);
  });

  it("keeps one slice per site, day, dimension and key, and removes them with the site", async () => {
    await db.exec(sql(HIDDEN));
    for (const table of ["GscQuerySlice", "GscDimensionTotal"]) {
      const insert = (id: string) =>
        db.query(`INSERT INTO "${table}" ("id", "siteId", "date", "dimension", "key", "clicks", "impressions") VALUES ($1, 's1', '2026-12-01', 'device', 'MOBILE', 1, 2)`, [id]);
      await insert(`${table}-1`);
      await expect(insert(`${table}-2`)).rejects.toThrow(/unique/i);
    }
    await db.query(`DELETE FROM "Site" WHERE "id" = 's1'`);
    for (const table of ["GscQuerySlice", "GscDimensionTotal"]) {
      expect((await db.query(`SELECT count(*)::int AS n FROM "${table}"`)).rows).toEqual([{ n: 0 }]);
    }
  });
});

import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

// The property totals migration on the real chain (PGlite): it only adds
// tables, indexes and foreign keys, and data stored before it stays as it was.

const MIGRATIONS_DIR = join(__dirname, "migrations");
const TOTALS = "20261214000000_gsc_totals_coverage";

const all = readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();
const earlier = all.filter((name) => name < TOTALS);
const sql = (name: string) => readFileSync(join(MIGRATIONS_DIR, name, "migration.sql"), "utf8");

let db: PGlite;

describe(`${TOTALS} migration`, () => {
  beforeEach(async () => {
    db = new PGlite();
    for (const name of earlier) await db.exec(sql(name));
    await db.query(`INSERT INTO "User" ("id", "email", "updatedAt") VALUES ('u1', 'u1@test', now())`);
    await db.query(`INSERT INTO "Site" ("id", "userId", "domain", "gscProperty", "updatedAt") VALUES ('s1', 'u1', 'a.example', 'sc-domain:a.example', now())`);
    await db.query(`INSERT INTO "Page" ("id", "siteId", "url", "date", "clicks", "impressions") VALUES ('p1', 's1', 'https://a.example/', '2026-12-01', 7, 70)`);
    await db.query(`INSERT INTO "Keyword" ("id", "siteId", "query", "date", "clicks", "impressions") VALUES ('k1', 's1', 'a example', '2026-12-01', 3, 30)`);
  });

  it("is the newest migration in the chain", () => {
    expect(all.at(-1)).toBe(TOTALS);
  });

  it("is additive only: no drop, rename, alter of a column, update or delete", () => {
    const statements = sql(TOTALS)
      .split(";")
      .map((s) => s.replace(/--.*$/gm, "").trim())
      .filter(Boolean);
    expect(statements.length).toBeGreaterThan(0);
    for (const s of statements) {
      // Constraints only on the two new tables.
      expect(s, s).toMatch(/^(CREATE TABLE|CREATE (UNIQUE )?INDEX|ALTER TABLE "(GscDailyTotal|GscImport)" ADD CONSTRAINT)/);
      // A foreign key's ON DELETE / ON UPDATE rule is not a delete or an update.
      const body = s.replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL|RESTRICT|NO ACTION)/g, "");
      expect(body, s).not.toMatch(/\b(DROP|RENAME|DELETE|UPDATE|TRUNCATE|ALTER COLUMN)\b/);
    }
  });

  it("keeps existing rows and adds empty tables", async () => {
    await db.exec(sql(TOTALS));
    expect((await db.query(`SELECT "clicks" FROM "Page" WHERE "id" = 'p1'`)).rows).toEqual([{ clicks: 7 }]);
    expect((await db.query(`SELECT "clicks" FROM "Keyword" WHERE "id" = 'k1'`)).rows).toEqual([{ clicks: 3 }]);
    expect((await db.query(`SELECT count(*)::int AS n FROM "GscDailyTotal"`)).rows).toEqual([{ n: 0 }]);
    expect((await db.query(`SELECT count(*)::int AS n FROM "GscImport"`)).rows).toEqual([{ n: 0 }]);
  });

  it("keeps one totals row per site and day, and removes them with the site", async () => {
    await db.exec(sql(TOTALS));
    const insert = (id: string) =>
      db.query(
        `INSERT INTO "GscDailyTotal" ("id", "siteId", "date", "property", "clicks", "impressions", "updatedAt") VALUES ($1, 's1', '2026-12-01', 'sc-domain:a.example', 1, 2, now())`,
        [id]
      );
    await insert("t1");
    await expect(insert("t2")).rejects.toThrow(/unique/i);
    await db.query(`DELETE FROM "Site" WHERE "id" = 's1'`);
    expect((await db.query(`SELECT count(*)::int AS n FROM "GscDailyTotal"`)).rows).toEqual([{ n: 0 }]);
  });
});

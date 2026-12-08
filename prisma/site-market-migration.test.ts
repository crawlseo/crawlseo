import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { resolveMarket } from "@/lib/dataforseo/market";

// Runs the real migration chain in an in-process Postgres (PGlite): a site
// added before the market migration keeps working and gets the default market.

const MIGRATIONS_DIR = join(__dirname, "migrations");
const MARKET = "20261208000000_site_market";

const all = readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();
const earlier = all.filter((name) => name < MARKET);

function migrationSql(name: string): string {
  return readFileSync(join(MIGRATIONS_DIR, name, "migration.sql"), "utf8");
}

let db: PGlite;

async function site(id: string) {
  const { rows } = await db.query<{ marketCountry: string | null; marketLanguage: string | null }>(
    `SELECT "marketCountry", "marketLanguage" FROM "Site" WHERE "id" = $1`,
    [id]
  );
  return rows[0];
}

describe(`${MARKET} migration`, () => {
  beforeEach(async () => {
    db = new PGlite();
    for (const name of earlier) await db.exec(migrationSql(name));
    await db.query(`INSERT INTO "User" ("id", "email", "updatedAt") VALUES ('u1', 'u1@test', now())`);
    await db.query(
      `INSERT INTO "Site" ("id", "userId", "domain", "updatedAt") VALUES ('old', 'u1', 'old.example', now())`
    );
  });

  it("is in the migration chain", () => {
    expect(all).toContain(MARKET);
  });

  it("adds two nullable columns and leaves existing sites on the default market", async () => {
    await db.exec(migrationSql(MARKET));
    const row = await site("old");
    expect(row).toEqual({ marketCountry: null, marketLanguage: null });
    expect(resolveMarket(row)).toMatchObject({ locationCode: 2840, languageCode: "en", saved: false });

    const { rows } = await db.query<{ column_name: string; is_nullable: string; data_type: string; column_default: string | null }>(
      `SELECT column_name, is_nullable, data_type, column_default FROM information_schema.columns
       WHERE table_name = 'Site' AND column_name IN ('marketCountry', 'marketLanguage') ORDER BY column_name`
    );
    expect(rows).toEqual([
      { column_name: "marketCountry", is_nullable: "YES", data_type: "text", column_default: null },
      { column_name: "marketLanguage", is_nullable: "YES", data_type: "text", column_default: null },
    ]);
  });

  it("stores a market and clears it again", async () => {
    await db.exec(migrationSql(MARKET));
    await db.query(`UPDATE "Site" SET "marketCountry" = 'SE', "marketLanguage" = 'sv' WHERE "id" = 'old'`);
    expect(resolveMarket(await site("old"))).toMatchObject({ locationCode: 2752, languageCode: "sv" });
    await db.query(`UPDATE "Site" SET "marketCountry" = NULL, "marketLanguage" = NULL WHERE "id" = 'old'`);
    expect(resolveMarket(await site("old")).saved).toBe(false);
  });

  it("is additive: it only adds columns", () => {
    const sql = migrationSql(MARKET).replace(/--.*$/gm, "");
    expect(sql).toMatch(/ALTER TABLE "Site" ADD COLUMN/);
    expect(sql).not.toMatch(/\b(DROP|RENAME|NOT NULL|UPDATE|DELETE)\b/i);
  });
});

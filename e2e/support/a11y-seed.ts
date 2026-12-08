import { execFileSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";

// Data for the accessibility checks of signed-in pages (e2e/a11y.e2e.ts).
// Runs only when E2E_DATABASE_URL points at a throwaway database: it creates
// one user with a known session token, the Quilltab demo site from
// scripts/seed-demo.ts, and index status rows so the Pages table shows its
// index columns in every state.

export const A11Y_EMAIL = "a11y@example.test";
export const A11Y_SESSION_TOKEN = "e2e-a11y-session-token";

export async function seedA11y(databaseUrl: string): Promise<void> {
  const db = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    const user = await db.user.upsert({
      where: { email: A11Y_EMAIL },
      update: {},
      create: { email: A11Y_EMAIL, name: "A11y Check" },
    });
    await db.session.upsert({
      where: { sessionToken: A11Y_SESSION_TOKEN },
      update: { expires: new Date(Date.now() + 86_400_000) },
      create: { sessionToken: A11Y_SESSION_TOKEN, userId: user.id, expires: new Date(Date.now() + 86_400_000) },
    });

    execFileSync("npx", ["tsx", "scripts/seed-demo.ts", `--email=${A11Y_EMAIL}`], {
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: "inherit",
    });

    const site = await db.site.findFirstOrThrow({ where: { userId: user.id } });
    const pages = await db.page.findMany({ where: { siteId: site.id }, distinct: ["url"], select: { url: true }, take: 8 });
    const now = new Date();
    // indexed, not indexed, dropped (a PASS before, FAIL now) and unknown (no verdict)
    const verdicts = ["PASS", "NEUTRAL", "FAIL", null] as const;
    await db.indexStatusChange.deleteMany({ where: { siteId: site.id } });
    await db.indexStatus.deleteMany({ where: { siteId: site.id } });
    for (const [i, { url }] of pages.entries()) {
      const verdict = verdicts[i % verdicts.length];
      await db.indexStatus.create({
        data: {
          siteId: site.id,
          url,
          verdict,
          coverageState: verdict === "PASS" ? "Submitted and indexed" : verdict ? "Crawled - currently not indexed" : null,
          lastCrawlTime: verdict ? new Date(now.getTime() - 5 * 86_400_000) : null,
          inspectedAt: now,
          stateSince: new Date(now.getTime() - 3 * 86_400_000),
        },
      });
      if (verdict === "FAIL") {
        await db.indexStatusChange.create({
          data: { siteId: site.id, url, fromVerdict: "PASS", toVerdict: "FAIL", observedAt: now },
        });
      }
    }
  } finally {
    await db.$disconnect();
  }
}

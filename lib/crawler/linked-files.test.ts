import type { PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// Files a page links to: a file that answers is fine however large it is, and
// it is not downloaded; one that is gone is a broken link. Real Prisma client
// on PGlite; DNS and fetch are stubbed.

const holder = vi.hoisted(() => ({ db: null as PrismaClient | null }));
const { lookup } = vi.hoisted(() => ({ lookup: vi.fn(async () => [{ address: "93.184.216.34", family: 4 }]) }));

vi.mock("dns/promises", () => ({ lookup, default: { lookup } }));
vi.mock("@/lib/db", async () => {
  const { lazyDb } = await import("@/lib/testing/pglite");
  return { db: lazyDb(holder) };
});

import { createTestDb, type TestDb } from "@/lib/testing/pglite";
import { runSiteCrawl } from "./engine";

let t: TestDb;
let db: PrismaClient;

beforeAll(async () => {
  t = await createTestDb();
  db = holder.db = t.db;
  await db.user.create({ data: { id: "u1", email: "demo@quilltab.app" } });
  await db.site.create({ data: { id: "s1", userId: "u1", domain: "quilltab.app" } });
}, 120_000);

afterAll(async () => {
  await t?.close();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const MB = 1024 * 1024;

/** A body of `size` bytes that counts what was read of it. */
function countedBody(size: number, read: { bytes: number }) {
  return new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (read.bytes >= size) return controller.close();
        read.bytes += MB;
        controller.enqueue(new Uint8Array(MB));
      },
    },
    { highWaterMark: 0 }
  );
}

describe("files a page links to", () => {
  it("a 12 MB PDF is not a broken link and is not downloaded; a missing one is", async () => {
    const read = { bytes: 0 };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL) => {
        const path = new URL(String(input)).pathname;
        if (path === "/guidelines.pdf") return new Response(countedBody(12 * MB, read), { status: 200, headers: { "content-type": "application/pdf" } });
        if (path !== "/") return new Response("not found", { status: 404 });
        return new Response(
          `<html><head><title>Quilltab, invoices for freelancers</title></head><body><h1>Quilltab</h1><a href="/guidelines.pdf">Guidelines</a><a href="/gone.pdf">Old</a></body></html>`,
          { status: 200, headers: { "content-type": "text/html" } }
        );
      })
    );
    const crawl = await runSiteCrawl("s1", "quilltab.app", 20);
    const broken = await db.crawlIssue.findMany({ where: { crawlId: crawl.crawlId, type: "BROKEN_LINK" }, select: { url: true, severity: true } });
    expect(broken).toEqual([{ url: "https://quilltab.app/gone.pdf", severity: "CRITICAL" }]);
    expect(read.bytes).toBe(0);
  });
});

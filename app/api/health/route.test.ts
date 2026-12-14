import { afterEach, describe, expect, it, vi } from "vitest";

const { db } = vi.hoisted(() => ({ db: { $queryRaw: vi.fn() } }));
vi.mock("@/lib/db", () => ({ db }));

import { GET as apiHealth } from "./route";
import { GET as health } from "@/app/health/route";

afterEach(() => vi.restoreAllMocks());

describe("GET /api/health", () => {
  it("answers ok when the database answers", async () => {
    db.$queryRaw.mockResolvedValueOnce([{ "?column?": 1 }]);
    const res = await apiHealth();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("answers 503 with the status only, and logs the database error on the server", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const secret = "password authentication failed for user \"crawlseo\" at db.internal:5432";
    db.$queryRaw.mockRejectedValueOnce(new Error(secret));
    const res = await apiHealth();
    expect(res.status).toBe(503);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ status: "error" });
    expect(text).not.toContain("password");
    expect(text).not.toContain("db.internal");
    expect(log).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ message: secret }));
  });

  it("has the same shape as /health", async () => {
    db.$queryRaw.mockResolvedValue([]);
    expect(await (await apiHealth()).json()).toEqual(await (await health()).json());
    db.$queryRaw.mockRejectedValue(new Error("down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const [a, b] = [await apiHealth(), await health()];
    expect([a.status, await a.json()]).toEqual([b.status, await b.json()]);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

// The dashboard layout lists the user's sites in the sidebar. Prisma drops a
// filter whose value is undefined, so a session without a user id must never
// reach the query: it would list every site on the server.

const { auth, db } = vi.hoisted(() => ({
  auth: vi.fn(async (): Promise<unknown> => ({ user: { id: "user-1", email: "a@b.example" } })),
  db: {
    site: { findMany: vi.fn(async () => [{ id: "site-a", domain: "a.example" }]) },
    page: { groupBy: vi.fn(async () => []) },
  },
}));

vi.mock("@/lib/auth", () => ({ auth }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`);
  }),
}));
vi.mock("@/components/layout/app-shell", () => ({ AppShell: () => null }));
vi.mock("@/lib/update-check", () => ({ availableUpdate: () => null }));
vi.mock("@/lib/cloud-hints", () => ({ cloudHintsEnabled: () => false }));

const { default: DashboardLayout } = await import("./layout");

beforeEach(() => {
  db.site.findMany.mockClear();
  db.page.groupBy.mockClear();
});

describe("dashboard layout", () => {
  it("queries the signed-in user's sites", async () => {
    await DashboardLayout({ children: null });
    expect(db.site.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: "user-1" } }));
  });

  it.each([null, {}, { user: null }, { user: {} }, { user: { id: "" } }, { user: { email: "a@b.example" } }])(
    "sends session %j to login and runs no query",
    async (session) => {
      auth.mockResolvedValueOnce(session);
      await expect(DashboardLayout({ children: null })).rejects.toThrow("redirect:/login");
      expect(db.site.findMany).not.toHaveBeenCalled();
      expect(db.page.groupBy).not.toHaveBeenCalled();
    }
  );
});

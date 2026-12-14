import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// The header's "Data as of" date is read from the database; this test's db is a mock.
vi.mock("@/lib/data-as-of", () => ({
  dataAsOf: { gsc: async () => null, crawl: async () => null, vitals: async () => null },
}));

// Alerts are shown in the app and, when the user set them up in Settings, sent to their webhook and email.
// Delivery is per account, not per alert, so the page must not name the stored per-alert channel.

const { db } = vi.hoisted(() => ({
  db: {
    site: { findUnique: vi.fn(async () => ({ userId: "user-1", domain: "quilltab.app" })) },
    alert: {
      findMany: vi.fn(async () => [
        { id: "a1", type: "traffic_drop", channel: "email", enabled: true, lastFired: null, config: { threshold: 20 } },
      ]),
    },
  },
}));

const { auth, ensureDefaultAlerts } = vi.hoisted(() => ({
  auth: vi.fn(async (): Promise<unknown> => ({ user: { id: "user-1" } })),
  ensureDefaultAlerts: vi.fn(async () => undefined),
}));
vi.mock("@/lib/auth", () => ({ auth }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/lib/alerts/evaluate", () => ({ ensureDefaultAlerts }));
// Like Next's redirect, this one ends the render.
vi.mock("next/navigation", () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`);
  }),
  useRouter: () => ({ refresh: () => {} }),
}));

const { default: AlertsPage } = await import("./page");

describe("alerts page", () => {
  it("points to the webhook and email settings, and names no per-alert channel", async () => {
    const html = renderToStaticMarkup(await AlertsPage({ params: Promise.resolve({ siteId: "site-1" }) }));
    expect(html).toContain("traffic drop");
    expect(html).toContain("Never fired");
    expect(html).not.toMatch(/channel/i);
    expect(html).toContain('href="/settings#webhook"');
    expect(html).toContain('href="/settings#email"');
  });

  it("only reads: rendering adds no alert rows", async () => {
    ensureDefaultAlerts.mockClear();
    await AlertsPage({ params: Promise.resolve({ siteId: "site-1" }) });
    expect(ensureDefaultAlerts).not.toHaveBeenCalled();
  });

  it("says how to add rules when the site has none", async () => {
    db.alert.findMany.mockResolvedValueOnce([]);
    const html = renderToStaticMarkup(await AlertsPage({ params: Promise.resolve({ siteId: "site-1" }) }));
    expect(html).toContain("This site has no alert rules. Click Evaluate now to add the default rules and check them.");
  });

  it.each([null, {}, { user: {} }, { user: { id: "" } }])("sends session %j to login before any query", async (session) => {
    db.site.findUnique.mockClear();
    db.alert.findMany.mockClear();
    auth.mockResolvedValueOnce(session);
    await expect(AlertsPage({ params: Promise.resolve({ siteId: "site-1" }) })).rejects.toThrow("redirect:/login");
    expect(db.site.findUnique).not.toHaveBeenCalled();
    expect(db.alert.findMany).not.toHaveBeenCalled();
  });
});

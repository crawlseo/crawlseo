import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The header's "Data as of" date is read from the database; this test's db is a mock.
vi.mock("@/lib/data-as-of", () => ({
  dataAsOf: { gsc: async () => null, crawl: async () => null, vitals: async () => null },
}));

// Alerts are shown in the app and, when the user set them up in Settings, sent to their webhook and email.
// Delivery is per account, not per alert, so the page must not name the stored per-alert channel.

type Row = { id: string; type: string; channel: string; enabled: boolean; lastFired: Date | null; config: unknown };
const row = (over: Partial<Row>): Row => ({ id: "a1", type: "TRAFFIC_DROP", channel: "EMAIL", enabled: true, lastFired: null, config: { thresholdPct: -20 }, ...over });

const { db, settings } = vi.hoisted(() => ({
  db: {
    site: { findUnique: vi.fn(async () => ({ userId: "user-1", domain: "quilltab.app" })) },
    alert: { findMany: vi.fn(async (): Promise<unknown[]> => []) },
    job: { findMany: vi.fn(async (): Promise<unknown[]> => []) },
  },
  settings: {
    getWebhook: vi.fn(async (): Promise<{ url: string; secret: string } | null> => null),
    getAlertEmail: vi.fn(async () => ({ recipients: [] as string[], enabled: false })),
  },
}));
vi.mock("@/lib/user-settings", () => settings);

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

async function page(): Promise<string> {
  return renderToStaticMarkup(await AlertsPage({ params: Promise.resolve({ siteId: "site-1" }) }));
}

/** What a person reads: the page without its tags. */
const words = (html: string) => html.replace(/<[^>]+>/g, "").replaceAll("&quot;", '"').replace(/\s+/g, " ");

beforeEach(() => {
  vi.stubEnv("SMTP_HOST", "");
  db.alert.findMany.mockResolvedValue([row({})]);
});
afterEach(() => vi.unstubAllEnvs());

describe("where a new alert goes", () => {
  const smtp = () => {
    vi.stubEnv("SMTP_HOST", "smtp.quilltab.app");
    vi.stubEnv("SMTP_FROM", "seo@quilltab.app");
  };

  it("with nothing set up: this page only, and the two ways to get it elsewhere", async () => {
    const html = await page();
    expect(words(html)).toContain(
      "A new alert shows on this page only. To get it by email, set up email alerts. To get it in another app, for example through Zapier or n8n, add a webhook."
    );
    expect(html).toContain('href="/settings#email"');
    expect(html).toContain('href="/settings#webhook"');
  });

  it("names no address while the emails are off, or without a mail server to send them", async () => {
    settings.getAlertEmail.mockResolvedValue({ recipients: ["olga@quilltab.app"], enabled: true });
    expect(await page()).not.toContain("olga@quilltab.app");
    smtp();
    settings.getAlertEmail.mockResolvedValue({ recipients: ["olga@quilltab.app"], enabled: false });
    const html = await page();
    expect(words(html)).toContain("A new alert shows on this page only. To get it by email, set up email alerts.");
    expect(html).not.toContain("olga@quilltab.app");
    settings.getAlertEmail.mockResolvedValue({ recipients: [], enabled: false });
  });

  it("names the webhook's host and the addresses once they are set up", async () => {
    settings.getWebhook.mockResolvedValueOnce({ url: "https://hooks.zapier.com/hooks/catch/1/secret-path", secret: "s" });
    const html = await page();
    expect(words(html)).toContain("A new alert shows on this page. It also goes to your webhook at hooks.zapier.com. To get it by email, set up email alerts.");
    expect(html).not.toContain("secret-path");

    smtp();
    settings.getAlertEmail.mockResolvedValueOnce({ recipients: ["a@quilltab.app", "b@quilltab.app"], enabled: true });
    expect(words(await page())).toContain("A new alert shows on this page. It is also emailed to a@quilltab.app, b@quilltab.app. To get it in another app");
  });

  it("offers nothing where the server allows neither", async () => {
    vi.stubEnv("ALERT_WEBHOOKS_ENABLED", "false");
    vi.stubEnv("ALERT_EMAILS_ENABLED", "false");
    const html = await page();
    expect(words(html)).toContain("A new alert shows on this page only.");
    expect(html).not.toContain("/settings#");
  });
});

describe("alerts page", () => {
  it("says each rule in words: no type, no JSON, no per-alert channel", async () => {
    db.alert.findMany.mockResolvedValue([
      row({}),
      row({ id: "a2", type: "CRAWL_ISSUES", config: {} }),
      row({ id: "a3", type: "POSITION_CHANGE", config: { threshold: 5, period: "7d" } }),
      row({ id: "a4", type: "NEW_404", config: null }),
      row({ id: "a5", type: "VITALS_DEGRADED", config: [1], enabled: false }),
    ]);
    const text = words(await page());
    expect(text).toContain("Fewer clicks from GoogleWhen clicks in the last 7 days fall by 20% or more against the 7 days before.");
    expect(text).toContain("Last alert: NeverOn");
    expect(text).toContain("2 places or more worse");
    // A type nothing checks and an alert that is off both say Off.
    expect(text.match(/Last alert: NeverOff/g)).toHaveLength(2);
    expect(text).not.toMatch(/[{}[\]"_]|threshold|fired|evaluate|GSC|channel/i);
  });

  it("says when the last alert came and what it said", async () => {
    db.alert.findMany.mockResolvedValue([row({ lastFired: new Date("2026-12-24T06:04:10Z") }), row({ id: "a2", type: "CRAWL_ISSUES", lastFired: new Date("2026-10-02T06:00:00Z") })]);
    db.job.findMany.mockResolvedValueOnce([
      { result: { fired: 1, firedAt: "2026-12-24T06:04:10.050Z", fires: [{ alertId: "a1", message: "quilltab.app got no clicks." }] } },
    ]);
    const text = words(await page());
    expect(text).toContain("Last alert: 24 Dec 2026 06:04 UTC. quilltab.app got no clicks.");
    // Not stored any more: the date alone.
    expect(text).toContain("Last alert: 2 Oct 2026 06:00 UTCOn");
  });

  it("only reads: rendering adds no alert rows", async () => {
    ensureDefaultAlerts.mockClear();
    await AlertsPage({ params: Promise.resolve({ siteId: "site-1" }) });
    expect(ensureDefaultAlerts).not.toHaveBeenCalled();
  });

  it("says how to add alerts when the site has none", async () => {
    db.alert.findMany.mockResolvedValueOnce([]);
    expect(await page()).toContain("This site has no alerts yet. Click Check now to add the standard ones and check them.");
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

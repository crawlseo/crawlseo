import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// The period comes from a cookie of the request; outside one, the default.
vi.mock("@/lib/period-server", () => ({ getPeriod: async () => 28 }));

// Search Console anonymises the query dimension on low-traffic properties, so
// a sync can legitimately store pages and zero keywords. The All sites home
// (once the portfolio dashboard) used to treat "no keywords" as "no sync yet": the onboarding
// checklist kept demanding a first sync and the site card hid its metrics
// behind "Waiting for first GSC sync…", even though the Page model (the
// source for those metrics, see lib/seo-metrics.ts) already has data.

const counts = vi.hoisted(() => ({ keywords: 0, pages: 0, crawls: 0 }));
const siteRows = vi.hoisted(() => ({ empty: false }));

const auth = vi.hoisted(() => vi.fn(async (): Promise<unknown> => ({ user: { id: "user-1" } })));
const findMany = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth", () => ({ auth }));
vi.mock("@/lib/db", () => ({
  db: {
    site: {
      findMany: async (...args: unknown[]) => {
        findMany(...args);
        return siteRows.empty
          ? []
          : [
              {
                id: "site-a",
                domain: "a.example",
                gscProperty: "https://a.example/",
                createdAt: new Date("2026-03-01T00:00:00Z"),
                _count: counts,
              },
            ];
      },
    },
  },
}));
vi.mock("@/lib/seo-metrics", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/seo-metrics")>();
  return {
    ...actual,
    getSitePeriodMetrics: async () => ({
      current: { clicks: 120, impressions: 4800, avgPosition: 9.2, avgCtr: 0.025, uniqueKeywords: 0 },
      previous: { clicks: 90, impressions: 4000, avgPosition: 11.4, avgCtr: 0.0225, uniqueKeywords: 0 },
      deltas: { clicks: 33.3, impressions: 20, avgPosition: 2.2, avgCtr: 11.1 },
    }),
  };
});
vi.mock("next/navigation", () => ({
  // Like Next's redirect, this one ends the render.
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`);
  }),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
}));
vi.mock("next-auth/react", () => ({ signIn: vi.fn() }));
// Client components under test (the dashboard is what we render, but these
// children pull in browser-only hooks / modals we do not want in a node test).
vi.mock("@/components/sites/add-site-modal", () => ({
  AddSiteModal: ({ triggerLabel = "Add site" }: { triggerLabel?: string }) => `[add-site:${triggerLabel}]`,
}));
vi.mock("@/components/sites/sync-button", () => ({
  SyncButton: ({ variant, size }: { variant?: string; size?: string }) => `[sync:${variant ?? "default"}:${size ?? "default"}]`,
}));

import AllSitesPage from "./page";

async function render(next: typeof counts, empty = false): Promise<string> {
  Object.assign(counts, next);
  siteRows.empty = empty;
  const tree = await AllSitesPage();
  return renderToString(tree);
}

describe("All sites home", () => {
  it("lists each site with its numbers, a link into it and the add-site action", async () => {
    const html = await render({ keywords: 1200, pages: 27, crawls: 3 });
    expect(html).toContain(">All sites<");
    expect(html).toContain('href="/sites/site-a"');
    expect(html).toContain("a.example");
    expect(html).toContain("1.2K keyword rows");
    expect(html).toContain("3 crawls");
    expect(html).toContain("[add-site:Add site]");
    // Add site is the only primary button: Sync GSC on a card is small and secondary.
    expect(html).toContain("[sync:secondary:sm]");
    expect(html).not.toContain("[sync:default");
  });

  it("keeps the illustrated empty state with the add-site action when there are no sites", async () => {
    const html = await render({ keywords: 0, pages: 0, crawls: 0 }, true);
    expect(html).toContain("/illustrations/empty/empty-sites.svg");
    expect(html).toContain("No sites connected");
    expect(html).toContain("[add-site:Connect first site]");
    // The empty state opens the dialog instead of linking to /sites, which is this page.
    const emptyPanel = html.slice(html.indexOf("empty-sites.svg"));
    expect(emptyPanel).not.toContain('href="/sites"');
  });
});

describe("All sites keyword-vs-page gates", () => {
  it("treats a site with pages but no keywords as synced and shows its metrics", async () => {
    const html = await render({ keywords: 0, pages: 27, crawls: 1 });
    // The card must NOT hide the site behind the waiting state.
    expect(html).not.toContain("Waiting for first GSC sync");
    // The onboarding checklist must no longer nag for a first sync.
    expect(html).not.toContain("Sync GSC data");
    // Metrics derived from the Page model are shown.
    expect(html).toContain("Clicks");
    expect(html).toContain("Impressions");
  });

  it("still shows the waiting state before any sync at all", async () => {
    const html = await render({ keywords: 0, pages: 0, crawls: 0 });
    expect(html).toContain("Waiting for first GSC sync");
    expect(html).toContain("Sync GSC data");
  });

  it("treats a site with keywords as synced", async () => {
    const html = await render({ keywords: 5, pages: 3, crawls: 1 });
    expect(html).not.toContain("Waiting for first GSC sync");
    expect(html).not.toContain("Sync GSC data");
  });
});

describe("All sites scoping", () => {
  it("lists only the signed-in user's sites", async () => {
    findMany.mockClear();
    await render({ keywords: 0, pages: 0, crawls: 0 });
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: "user-1" } }));
  });

  // Prisma drops a filter whose value is undefined, so a query with session?.user?.id would list every site.
  it.each([null, {}, { user: null }, { user: {} }, { user: { id: "" } }, { user: { email: "a@b.example" } }])(
    "sends session %j to login and runs no query",
    async (session) => {
      findMany.mockClear();
      auth.mockResolvedValueOnce(session);
      await expect(AllSitesPage()).rejects.toThrow("redirect:/login");
      expect(findMany).not.toHaveBeenCalled();
    }
  );
});

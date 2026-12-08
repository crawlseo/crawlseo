import { expect, type BrowserContext } from "@playwright/test";

/** Signs the context in as the seeded user and returns the demo site's id. */
export async function signIn(context: BrowserContext, baseURL: string): Promise<string> {
  await context.addCookies([{ name: "authjs.session-token", value: process.env.E2E_SESSION_TOKEN!, url: baseURL }]);
  const res = await context.request.get("/sites");
  const siteId = (await res.text()).match(/href="\/sites\/([a-z0-9]+)"/)?.[1] ?? "";
  expect(siteId, "demo site link on /sites").not.toBe("");
  return siteId;
}

import { expect, test } from "@playwright/test";
import { signIn } from "./support/session";

// Keyboard paths through the app shell: skip link, mobile drawer and the
// scroll boxes around wide tables. Needs E2E_DATABASE_URL (see playwright.config.ts).

test.skip(!process.env.E2E_SESSION_TOKEN, "E2E_DATABASE_URL is not set");

test("the first Tab stop is Skip to content, and it moves focus to the page content", async ({ page, context, baseURL }) => {
  const siteId = await signIn(context, baseURL!);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/sites/${siteId}`);
  await page.waitForLoadState("networkidle");

  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();

  await page.keyboard.press("Enter");
  await expect(page.locator("main#main")).toBeFocused();
  // The next Tab stop is inside the page, not the sidebar.
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => !!document.activeElement?.closest("main"))).toBe(true);
});

test.describe("mobile drawer", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("opens with focus on Close, Esc closes it and focus returns to Open menu", async ({ page, context, baseURL }) => {
    const siteId = await signIn(context, baseURL!);
    await page.goto(`/sites/${siteId}`);
    await page.waitForLoadState("networkidle");

    const open = page.getByRole("button", { name: "Open menu" });
    await expect(open).toHaveAttribute("aria-expanded", "false");

    await open.focus();
    await page.keyboard.press("Enter");
    await expect(open).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("button", { name: "Close menu" })).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(open).toHaveAttribute("aria-expanded", "false");
    await expect(open).toBeFocused();

    // The Close button returns focus the same way.
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Close menu" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(open).toHaveAttribute("aria-expanded", "false");
    await expect(open).toBeFocused();
  });

  test("Esc in a menu inside the drawer closes that menu first", async ({ page, context, baseURL }) => {
    const siteId = await signIn(context, baseURL!);
    await page.goto(`/sites/${siteId}`);
    await page.waitForLoadState("networkidle");

    const open = page.getByRole("button", { name: "Open menu" });
    await open.click();
    const drawer = page.locator("#mobile-menu");
    await drawer.getByRole("button", { name: /^Workspace:/ }).click();
    await expect(page.getByRole("menu")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();
    await expect(open).toHaveAttribute("aria-expanded", "true");
  });
});

test.describe("wide tables", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("a table wider than the screen is a named Tab stop that scrolls with the arrow keys", async ({ page, context, baseURL }) => {
    const siteId = await signIn(context, baseURL!);
    await page.goto(`/sites/${siteId}/pages`);
    await page.waitForLoadState("networkidle");

    const region = page.getByRole("region", { name: "Pages table" });
    await expect(region).toHaveAttribute("tabindex", "0");
    await region.focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => region.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  });

  test("adds no Tab stop when the table fits", async ({ page, context, baseURL }) => {
    const siteId = await signIn(context, baseURL!);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/sites/${siteId}/vitals`);
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("region", { name: "Core Web Vitals table" })).not.toHaveAttribute("tabindex", /.*/);
  });
});

test("Delete site moves focus into its confirmation and back on Cancel", async ({ page, context, baseURL }) => {
  const siteId = await signIn(context, baseURL!);
  await page.goto(`/sites/${siteId}/settings`);
  await page.waitForLoadState("networkidle");

  const remove = page.getByRole("button", { name: "Delete site" });
  await remove.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(remove).toBeFocused();
});

test("a dialog is modal and keeps Tab inside it", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!);
  await page.goto("/sites");
  await page.waitForLoadState("networkidle");

  const trigger = page.getByRole("button", { name: "Add site" }).first();
  await trigger.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab");
    await expect.poll(() => dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test.describe("page addresses", () => {
  test("show the path, and the whole address on keyboard focus and on hover", async ({ page, context, baseURL }) => {
    const siteId = await signIn(context, baseURL!);
    await page.goto(`/sites/${siteId}/pages`);
    await page.waitForLoadState("networkidle");

    const link = page.getByRole("region", { name: "Pages table" }).getByRole("link").nth(1);
    const address = (await link.getAttribute("href"))!;
    await expect(link).toHaveText(new URL(address).pathname);
    const full = page.getByText(address, { exact: true });

    // From the link before it, so the focus comes from the keyboard.
    await page.getByRole("region", { name: "Pages table" }).getByRole("link").first().focus();
    await page.keyboard.press("Tab");
    await expect(link).toBeFocused();
    await expect(full).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(full).toBeHidden();

    await page.getByRole("heading", { level: 1 }).click();
    await link.hover();
    await expect(full).toBeVisible();
  });

  test.describe("on a touch screen", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test("a button next to the link shows the whole address", async ({ page, context, baseURL }) => {
      const siteId = await signIn(context, baseURL!);
      await page.goto(`/sites/${siteId}/pages`);
      await page.waitForLoadState("networkidle");

      const table = page.getByRole("region", { name: "Pages table" });
      const address = (await table.getByRole("link").first().getAttribute("href"))!;
      await table.getByRole("button", { name: /^Full address of/ }).first().tap();
      await expect(page.getByText(address, { exact: true })).toBeVisible();
    });
  });
});

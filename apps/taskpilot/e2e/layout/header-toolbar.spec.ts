import { test, expect } from "@playwright/test";

/** Stable selectors for the global header toolbar (HeaderActions → HeaderToolbarGroup). */
const TOOLBAR = {
  shortcutGroup: '[role="group"][aria-label="Pinned app shortcuts"]',
  appsMenu: '[aria-label="Open apps menu"]',
  userMenu: '[aria-label="Open user menu"]',
} as const;

/** Authenticated app routes that must render the global header toolbar. */
const ROUTES_WITH_TOOLBAR = [
  "/dashboard",
  "/dashboard/workload",
  "/board",
  "/reports",
  "/reports/team-workload",
  "/settings",
  "/settings/team",
  "/settings/profile",
  "/portal",
  "/onboarding",
  "/profile/standalone",
  "/org/nonexistent?error=not_found",
] as const;

/** Routes where the toolbar is intentionally absent (auth flows, redirects, etc.). */
const ROUTES_WITHOUT_TOOLBAR = [
  "/login",
  "/signup",
  "/",
  "/invite/fake-token",
  "/invite-customer-portal",
  "/about",
] as const;

async function assertToolbarVisible(page: import("@playwright/test").Page) {
  await expect(page.locator(TOOLBAR.shortcutGroup)).toBeVisible();
  await expect(page.locator(TOOLBAR.appsMenu)).toBeVisible();
  await expect(page.locator(TOOLBAR.userMenu)).toBeVisible();
}

async function assertToolbarAbsent(page: import("@playwright/test").Page) {
  await expect(page.locator(TOOLBAR.appsMenu)).toHaveCount(0);
}

test.describe("global header toolbar visibility (authenticated)", () => {
  for (const route of ROUTES_WITH_TOOLBAR) {
    test(`${route} shows header toolbar`, async ({ page }) => {
      await page.goto(route);
      await page.waitForLoadState("networkidle");

      if (page.url().includes("/login")) {
        test.skip(true, "Authenticated storage state required — save e2e/.auth/user.json");
      }

      await assertToolbarVisible(page);
    });
  }
});

test.describe("global header toolbar visibility (public)", () => {
  for (const route of ROUTES_WITHOUT_TOOLBAR) {
    test(`${route} does not show header toolbar`, async ({ page }) => {
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      await assertToolbarAbsent(page);
    });
  }
});

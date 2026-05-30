import { test, expect } from "@playwright/test";

const CRITICAL_TOUR_ROUTES = [
  {
    path: "/dashboard",
    anchors: ["dashboard-greeting", "dashboard-quick-actions", "dashboard-boards"],
  },
  {
    path: "/reports",
    anchors: ["reports-sidebar", "reports-catalog"],
  },
  {
    path: "/reports/team-workload",
    anchors: ["reports-sidebar", "reports-workload-filters"],
  },
  {
    path: "/settings",
    anchors: ["settings-sidebar", "settings-hero", "settings-sections"],
  },
  {
    path: "/settings/team",
    anchors: ["settings-sidebar", "settings-page-content"],
  },
  {
    path: "/onboarding",
    anchors: ["onboarding-welcome", "onboarding-checklist", "onboarding-actions"],
  },
] as const;

test.describe("contextual tour anchors", () => {
  for (const route of CRITICAL_TOUR_ROUTES) {
    test(`${route.path} exposes tour anchors`, async ({ page }) => {
      await page.goto(route.path);
      await page.waitForLoadState("networkidle");

      if (page.url().includes("/login")) {
        test.skip(true, "Authenticated storage state required — save e2e/.auth/user.json");
      }

      for (const anchor of route.anchors) {
        await expect(page.locator(`[data-tour="${anchor}"]`).first()).toBeVisible({
          timeout: 15_000,
        });
      }
    });
  }
});

test.describe("dashboard product tour", () => {
  test("auto-starts driver overlay on first visit", async ({ page }) => {
    await page.route("**/api/preferences", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ok: true, preferences: {} }),
        });
        return;
      }
      await route.continue();
    });

    await page.goto("/dashboard");
    await page.waitForLoadState("networkidle");

    if (page.url().includes("/login")) {
      test.skip(true, "Authenticated storage state required — save e2e/.auth/user.json");
    }

    const overlay = page.locator(".driver-overlay");
    await expect(overlay).toBeVisible({ timeout: 10_000 });
    await expect(page.locator(".taskpilot-tour-popover")).toBeVisible();
    await expect(page.getByText("Welcome to TaskPilot")).toBeVisible();
  });
});

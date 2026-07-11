import { test, expect } from "@playwright/test";

/**
 * Loader contracts: auth mutation busy, report copy, and board settle.
 */
test.describe("loader contracts (public)", () => {
  // Public auth pages must not inherit authenticated storage state.
  test.use({ storageState: { cookies: [], origins: [] } });

  test("forgot-password submit shows button aria-busy while request pending", async ({ page }) => {
    await page.route("**/api/auth/forgot-password**", async (route) => {
      await new Promise((r) => setTimeout(r, 1200));
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true }),
      });
    });

    await page.goto("/forgot-password");
    await page.getByRole("tab", { name: /email/i }).click().catch(() => undefined);
    await page.locator('input[type="email"], input[name="email"]').first().fill("loader-test@example.com");

    const submit = page.locator('button[type="submit"]').first();
    await expect(submit).toBeVisible();
    await submit.click();
    await expect(submit).toHaveAttribute("aria-busy", "true", { timeout: 2000 });
  });
});

test.describe("loader contracts (authenticated)", () => {
  test("soft nav lands on settings", async ({ page }) => {
    await page.goto("/dashboard");
    await page.waitForLoadState("domcontentloaded");
    if (page.url().includes("/login")) {
      test.skip(true, "Authenticated storage state required — save e2e/.auth/user.json");
    }

    await page.goto("/settings");
    await expect(page).toHaveURL(/\/settings/, { timeout: 15000 });
    await expect(page.locator("body")).toContainText(/settings|profile|organization|team/i);
  });

  test("reports tasks settled content has no bare Loading tasks report text", async ({ page }) => {
    await page.goto("/reports/tasks");
    await page.waitForLoadState("domcontentloaded");
    if (page.url().includes("/login")) {
      test.skip(true, "Authenticated storage state required — save e2e/.auth/user.json");
    }

    await page.waitForTimeout(1200);
    const body = await page.locator("body").innerText();
    expect(body).not.toMatch(/Loading tasks report/i);
  });

  test("board route settles with board chrome", async ({ page }) => {
    await page.goto("/board");
    await page.waitForLoadState("domcontentloaded");
    if (page.url().includes("/login")) {
      test.skip(true, "Authenticated storage state required — save e2e/.auth/user.json");
    }
    await page.waitForTimeout(800);
    const hasBoardUi =
      (await page.getByRole("button", { name: /add task|create column|new board/i }).count()) > 0 ||
      (await page.getByText(/no board|create your first|boards/i).count()) > 0 ||
      /\/board\//.test(page.url());
    expect(hasBoardUi).toBeTruthy();
  });
});

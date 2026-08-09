import { test, expect } from "@playwright/test";

/**
 * Smoke coverage for File Explorer access gates.
 * Full happy-path browsing requires FILE_EXPLORER_ENABLED + seeded org data.
 */
test.describe("File Explorer access", () => {
  test("unauthenticated /files redirects or denies", async ({ page }) => {
    await page.goto("/files");
    // Expect login or access denied — not a raw explorer table for anonymous users
    await expect(page.locator("body")).not.toContainText("Select a customer to browse files", {
      timeout: 15_000,
    });
  });
});

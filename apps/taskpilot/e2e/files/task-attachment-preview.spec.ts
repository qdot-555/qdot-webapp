import { test, expect } from "@playwright/test";

/**
 * Smoke: FilePreviewDialog is a client dialog — full happy-path needs an
 * authenticated task with a seeded image/PDF attachment.
 * This keeps a lightweight unauthenticated guard so the surface stays wired.
 */
test.describe("Task attachment preview", () => {
  test("board route is not a public attachment viewer", async ({ page }) => {
    await page.goto("/board");
    await expect(page.locator("body")).not.toContainText("Files on this task", {
      timeout: 15_000,
    });
  });
});

import { test, expect } from "@playwright/test";

test.describe("Task conversation", () => {
  test("board route does not expose conversation UI to anonymous visitors", async ({ page }) => {
    await page.goto("/board");
    await expect(page.locator("body")).not.toContainText("Start the conversation", {
      timeout: 15_000,
    });
  });
});

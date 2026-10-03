import { test, expect } from "@playwright/test";

/**
 * Org Messages smoke (anonymous / flag-off surface).
 * Authenticated staff/portal flows need storageState fixtures — covered by API tests.
 */
test.describe("Org Messages", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("anonymous visitors do not see the Messages FAB on public routes", async ({
    page,
  }) => {
    await page.goto("/login");
    await expect(page.locator('[data-tour="org-chat-fab"]')).toHaveCount(0, {
      timeout: 15_000,
    });
  });

  test("unauthenticated chat inbox API returns 401 (or 404 if flag off)", async ({
    request,
  }) => {
    const res = await request.get("/api/chat/threads");
    expect([401, 404]).toContain(res.status());
  });

  test("unauthenticated presence API returns 401 (or 404 if flag off)", async ({
    request,
  }) => {
    const res = await request.get(
      "/api/chat/presence?orgId=00000000-0000-0000-0000-000000000001"
    );
    expect([401, 404]).toContain(res.status());
  });

  test("unauthenticated unread API returns 401 (or 404 if flag off)", async ({
    request,
  }) => {
    const res = await request.get("/api/chat/unread");
    expect([401, 404]).toContain(res.status());
  });
});

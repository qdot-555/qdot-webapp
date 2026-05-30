import { test, expect } from "@playwright/test";
import { getAllTours } from "../../src/lib/tour/registry";

/** Representative paths for each registered tour (board/portal use placeholders). */
const TOUR_PATHS: { path: string; tourId: string }[] = [
  { path: "/onboarding", tourId: "onboarding" },
  { path: "/dashboard", tourId: "dashboard" },
  { path: "/board/__BOARD_ID__", tourId: "board" },
  { path: "/reports", tourId: "reports.hub" },
  { path: "/reports/team-workload", tourId: "reports.team-workload" },
  { path: "/reports/tasks", tourId: "reports.tasks" },
  { path: "/reports/worklog", tourId: "reports.worklog" },
  { path: "/reports/productivity", tourId: "reports.productivity" },
  { path: "/reports/audit", tourId: "reports.audit" },
  { path: "/reports/customers", tourId: "reports.customers" },
  { path: "/reports/members", tourId: "reports.members" },
  { path: "/settings", tourId: "settings.hub" },
  { path: "/settings/profile", tourId: "settings.profile" },
  { path: "/settings/password", tourId: "settings.password" },
  { path: "/settings/employee-profile", tourId: "settings.employee-profile" },
  { path: "/settings/organization/hub", tourId: "settings.organization.hub" },
  { path: "/settings/organization", tourId: "settings.organization" },
  { path: "/settings/organization/setup", tourId: "settings.organization.setup" },
  { path: "/settings/organization-structure", tourId: "settings.organization-structure" },
  { path: "/settings/team", tourId: "settings.team" },
  { path: "/settings/customers", tourId: "settings.customers" },
  { path: "/settings/client", tourId: "settings.client" },
  { path: "/settings/vendor", tourId: "settings.vendor" },
  { path: "/settings/task", tourId: "settings.task" },
  { path: "/settings/doc-in-out", tourId: "settings.doc-in-out" },
  { path: "/settings/dsc", tourId: "settings.dsc" },
  { path: "/settings/licenses", tourId: "settings.licenses" },
  { path: "/settings/billing", tourId: "settings.billing" },
  { path: "/portal", tourId: "portal.hub" },
  { path: "/portal/board/__BOARD_ID__", tourId: "portal.board" },
  { path: "/profile/standalone", tourId: "profile.standalone" },
];

const toursById = Object.fromEntries(getAllTours().map((t) => [t.id, t]));

async function walkTourSteps(
  page: import("@playwright/test").Page,
  maxSteps: number
): Promise<{ title: string; description: string; progress: string }[]> {
  const walked: { title: string; description: string; progress: string }[] = [];

  for (let i = 0; i < maxSteps; i++) {
    const popover = page.locator(".taskpilot-tour-popover");
    const visible = await popover.isVisible().catch(() => false);
    if (!visible) break;

    const title = (await popover.locator(".driver-popover-title").textContent())?.trim() ?? "";
    const description =
      (await popover.locator(".driver-popover-description").textContent())?.trim() ?? "";
    const progress =
      (await popover.locator(".driver-popover-progress-text").textContent())?.trim() ?? "";

    walked.push({ title, description, progress });

    const nextBtn = popover.locator(".driver-popover-next-btn");
    if (await nextBtn.isVisible().catch(() => false)) {
      await nextBtn.click();
      await page.waitForTimeout(500);
      continue;
    }
    break;
  }

  return walked;
}

test.describe("full tour walkthrough (every step via Next)", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/preferences", async (route) => {
      const method = route.request().method();
      if (method === "GET" || method === "PATCH" || method === "PUT") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ok: true, preferences: {} }),
        });
        return;
      }
      await route.continue();
    });
  });

  test("walk every step on all tour routes", async ({ page }) => {
    await page.goto("/dashboard");
    await page.waitForLoadState("networkidle");

    if (page.url().includes("/login")) {
      test.skip(true, "Authenticated storage state required — save e2e/.auth/user.json");
    }

    const boardHref = await page.locator('a[href^="/board/"]').first().getAttribute("href");
    const boardId = boardHref?.split("/board/")[1]?.split("/")[0];
    expect(boardId).toBeTruthy();

    const failures: string[] = [];

    for (const { path: pathTemplate, tourId } of TOUR_PATHS) {
      const path = pathTemplate.replaceAll("__BOARD_ID__", boardId!);
      const tour = toursById[tourId];
      expect(tour, `missing tour ${tourId}`).toBeTruthy();

      await page.evaluate(() => sessionStorage.removeItem("taskpilot:tour:v2"));
      await page.goto(path);
      await page.waitForLoadState("domcontentloaded");
      await page.waitForTimeout(2000);

      if (page.url().includes("/login")) {
        failures.push(`${path}: redirected to login`);
        continue;
      }

      const popover = page.locator(".taskpilot-tour-popover");
      const started = await popover.isVisible().catch(() => false);
      if (!started) {
        failures.push(`${path}: tour did not auto-start (url=${page.url()})`);
        continue;
      }

      const walked = await walkTourSteps(page, tour!.steps.length + 2);
      const overlayGone = !(await page.locator(".driver-overlay").isVisible().catch(() => false));

      if (walked.length !== tour!.steps.length) {
        failures.push(
          `${path} (${tourId}): expected ${tour!.steps.length} steps, walked ${walked.length}. Titles: ${walked.map((s) => s.title).join(" → ")}`
        );
      }

      for (let i = 0; i < Math.min(walked.length, tour!.steps.length); i++) {
        if (walked[i].title !== tour!.steps[i].title) {
          failures.push(
            `${path} step ${i + 1}: expected title "${tour!.steps[i].title}", got "${walked[i].title}"`
          );
        }
      }

      if (walked.length > 0 && !overlayGone) {
        failures.push(`${path}: tour still open after walking ${walked.length} steps`);
      }
    }

    expect(failures, failures.join("\n")).toEqual([]);
  });
});

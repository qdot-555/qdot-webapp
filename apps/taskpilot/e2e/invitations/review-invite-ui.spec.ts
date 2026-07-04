import { test, expect, type Page, type Route } from "@playwright/test";
import path from "node:path";

/**
 * Visual review of invitation screens.
 * Mocks invitation APIs so every state is reachable without DB seed data.
 * Run headed: yarn test:e2e e2e/invitations/review-invite-ui.spec.ts --headed --workers=1
 */

const TOKEN = "dGhpcyBpcyBhIHNlY3VyZSB0b2tlbiB3aXRoIDMyIGJ5dGVz";
const OUT = path.join(__dirname, "..", "..", "test-results", "invite-ui-review");

const baseInvitation = {
  id: "11111111-1111-1111-1111-111111111111",
  email: "invitee@example.com",
  role: "member" as const,
  status: "pending" as const,
  expiresAt: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
  organization: {
    id: "22222222-2222-2222-2222-222222222222",
    name: "Acme Consulting",
    logoUrl: null,
    description: "Tax and compliance team",
    slug: "acme-consulting",
    orgIdentifier: "xK9mN2pQ",
  },
  invitedBy: {
    displayName: "Priya Sharma",
    avatarUrl: null,
  },
  branches: [
    {
      id: "33333333-3333-3333-3333-333333333333",
      name: "Mumbai Office",
      type: "office",
      role: "branch_member",
      isPrimary: true,
    },
    {
      id: "44444444-4444-4444-4444-444444444444",
      name: "GST Team",
      type: "team",
      role: "branch_member",
      isPrimary: false,
    },
  ],
};

async function mockInvite(
  page: Page,
  opts: {
    ok?: boolean;
    status?: number;
    invitation?: Record<string, unknown>;
    viewer?: Record<string, unknown>;
    error?: string;
    code?: string;
  }
) {
  await page.route(`**/api/invitations/${TOKEN}`, async (route: Route) => {
    const invitation = { ...baseInvitation, ...(opts.invitation ?? {}) };
    const body = {
      ok: opts.ok ?? true,
      error: opts.error,
      code: opts.code,
      invitation,
      viewer: opts.viewer ?? {
        authenticated: false,
        email: null,
        emailMatches: false,
        alreadyMember: false,
        workspaceId: null,
        orgIdentifier: null,
      },
    };
    await route.fulfill({
      status: opts.status ?? 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });
}

async function shot(page: Page, name: string) {
  await page.screenshot({
    path: path.join(OUT, `${name}.png`),
    fullPage: true,
  });
}

// Public screens must not use saved auth storage
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Invitation UI review", () => {
  test("guest pending invite", async ({ page }) => {
    await mockInvite(page, {
      viewer: {
        authenticated: false,
        email: null,
        emailMatches: false,
        alreadyMember: false,
        workspaceId: null,
        orgIdentifier: null,
      },
    });
    await page.goto(`/invite/${TOKEN}`);
    await expect(page.getByRole("heading", { name: /you're invited/i })).toBeVisible();
    await expect(page.getByText("Acme Consulting")).toBeVisible();
    await expect(page.getByText("invitee@example.com")).toBeVisible();
    await expect(page.getByText("Mumbai Office")).toBeVisible();
    await expect(page.getByRole("button", { name: /sign in to accept/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /sign up/i })).toBeVisible();
    await shot(page, "01-guest-pending");
  });

  test("wrong account", async ({ page }) => {
    await mockInvite(page, {
      viewer: {
        authenticated: true,
        email: "other@example.com",
        emailMatches: false,
        alreadyMember: false,
        workspaceId: null,
        orgIdentifier: null,
      },
    });
    await page.goto(`/invite/${TOKEN}`);
    await expect(page.getByRole("heading", { name: /you're invited/i })).toBeVisible();
    await expect(page.getByText(/wrong account/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /switch account/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /stay signed in/i })).toBeVisible();
    await shot(page, "02-wrong-account");
  });

  test("ready to accept", async ({ page }) => {
    await mockInvite(page, {
      viewer: {
        authenticated: true,
        email: "invitee@example.com",
        emailMatches: true,
        alreadyMember: false,
        workspaceId: null,
        orgIdentifier: null,
      },
    });
    await page.goto(`/invite/${TOKEN}`);
    await expect(page.getByRole("button", { name: /accept invitation/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /^decline$/i })).toBeVisible();
    await expect(page.getByText(/signed in as/i)).toBeVisible();
    await shot(page, "03-ready-to-accept");
  });

  test("already a member", async ({ page }) => {
    await mockInvite(page, {
      viewer: {
        authenticated: true,
        email: "invitee@example.com",
        emailMatches: true,
        alreadyMember: true,
        workspaceId: "ws-1",
        orgIdentifier: "xK9mN2pQ",
      },
    });
    await page.goto(`/invite/${TOKEN}`);
    await expect(page.getByRole("heading", { name: /already a member/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /open acme consulting/i })).toBeVisible();
    await shot(page, "04-already-member");
  });

  test("expired invite", async ({ page }) => {
    await mockInvite(page, {
      ok: false,
      status: 410,
      code: "expired",
      error: "This invitation has expired",
      invitation: { status: "expired" },
      viewer: {
        authenticated: false,
        email: null,
        emailMatches: false,
        alreadyMember: false,
        workspaceId: null,
        orgIdentifier: null,
      },
    });
    await page.goto(`/invite/${TOKEN}`);
    await expect(page.getByRole("heading", { name: /invitation expired/i })).toBeVisible();
    await shot(page, "05-expired");
  });

  test("invalid invite", async ({ page }) => {
    await page.route(`**/api/invitations/${TOKEN}`, async (route) => {
      await route.fulfill({
        status: 404,
        contentType: "application/json",
        body: JSON.stringify({
          ok: false,
          error: "Invitation not found",
          code: "not_found",
        }),
      });
    });
    await page.goto(`/invite/${TOKEN}`);
    await expect(page.getByRole("heading", { name: /invalid invitation/i })).toBeVisible();
    await shot(page, "06-invalid");
  });

  test("accept success", async ({ page }) => {
    await mockInvite(page, {
      viewer: {
        authenticated: true,
        email: "invitee@example.com",
        emailMatches: true,
        alreadyMember: false,
        workspaceId: null,
        orgIdentifier: null,
      },
    });
    await page.route(`**/api/invitations/${TOKEN}/accept`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          membership: {
            organization: {
              name: "Acme Consulting",
              orgIdentifier: "xK9mN2pQ",
            },
            workspaceId: "ws-1",
          },
        }),
      });
    });
    await page.goto(`/invite/${TOKEN}`);
    await page.getByRole("button", { name: /accept invitation/i }).click();
    await expect(page.getByRole("heading", { name: /welcome to the team/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /open acme consulting/i })).toBeVisible();
    await shot(page, "07-success");
  });

  test("accept error shows inline alert", async ({ page }) => {
    await mockInvite(page, {
      viewer: {
        authenticated: true,
        email: "invitee@example.com",
        emailMatches: true,
        alreadyMember: false,
        workspaceId: null,
        orgIdentifier: null,
      },
    });
    await page.route(`**/api/invitations/${TOKEN}/accept`, async (route) => {
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({
          ok: false,
          error: "Failed to accept invitation",
          code: "server_error",
        }),
      });
    });
    await page.goto(`/invite/${TOKEN}`);
    await page.getByRole("button", { name: /accept invitation/i }).click();
    await expect(page.getByText(/something went wrong/i)).toBeVisible();
    await expect(page.getByText(/failed to accept invitation/i)).toBeVisible();
    // Button must remain usable — not a dead click
    await expect(page.getByRole("button", { name: /accept invitation/i })).toBeEnabled();
    await shot(page, "08-accept-error-inline");
  });

  test("login with invitation context", async ({ page }) => {
    await page.goto(
      `/login?redirect=${encodeURIComponent(`/invite/${TOKEN}`)}&invitation=pending&email=invitee@example.com`
    );
    await expect(page.getByText(/pending invitation/i)).toBeVisible();
    const emailInput = page.locator('input[type="email"], input[name="email"]').first();
    if (await emailInput.isVisible()) {
      await expect(emailInput).toHaveValue("invitee@example.com");
    }
    await shot(page, "09-login-invite-context");
  });

  test("customer portal invite missing token", async ({ page }) => {
    await page.goto("/invite-customer-portal");
    await expect(page.getByRole("heading", { name: /invalid invitation/i })).toBeVisible();
    await shot(page, "10-portal-invalid");
  });
});

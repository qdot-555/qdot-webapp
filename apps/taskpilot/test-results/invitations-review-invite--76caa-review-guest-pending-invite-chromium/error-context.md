# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: invitations\review-invite-ui.spec.ts >> Invitation UI review >> guest pending invite
- Location: e2e\invitations\review-invite-ui.spec.ts:95:7

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: page.goto: net::ERR_ABORTED; maybe frame was detached?
Call log:
  - navigating to "http://localhost:3000/invite/dGhpcyBpcyBhIHNlY3VyZSB0b2tlbiB3aXRoIDMyIGJ5dGVz", waiting until "load"

```

# Test source

```ts
  6   |  * Mocks invitation APIs so every state is reachable without DB seed data.
  7   |  * Run headed: yarn test:e2e e2e/invitations/review-invite-ui.spec.ts --headed --workers=1
  8   |  */
  9   | 
  10  | const TOKEN = "dGhpcyBpcyBhIHNlY3VyZSB0b2tlbiB3aXRoIDMyIGJ5dGVz";
  11  | const OUT = path.join(__dirname, "..", "..", "test-results", "invite-ui-review");
  12  | 
  13  | const baseInvitation = {
  14  |   id: "11111111-1111-1111-1111-111111111111",
  15  |   email: "invitee@example.com",
  16  |   role: "member" as const,
  17  |   status: "pending" as const,
  18  |   expiresAt: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
  19  |   organization: {
  20  |     id: "22222222-2222-2222-2222-222222222222",
  21  |     name: "Acme Consulting",
  22  |     logoUrl: null,
  23  |     description: "Tax and compliance team",
  24  |     slug: "acme-consulting",
  25  |     orgIdentifier: "xK9mN2pQ",
  26  |   },
  27  |   invitedBy: {
  28  |     displayName: "Priya Sharma",
  29  |     avatarUrl: null,
  30  |   },
  31  |   branches: [
  32  |     {
  33  |       id: "33333333-3333-3333-3333-333333333333",
  34  |       name: "Mumbai Office",
  35  |       type: "office",
  36  |       role: "branch_member",
  37  |       isPrimary: true,
  38  |     },
  39  |     {
  40  |       id: "44444444-4444-4444-4444-444444444444",
  41  |       name: "GST Team",
  42  |       type: "team",
  43  |       role: "branch_member",
  44  |       isPrimary: false,
  45  |     },
  46  |   ],
  47  | };
  48  | 
  49  | async function mockInvite(
  50  |   page: Page,
  51  |   opts: {
  52  |     ok?: boolean;
  53  |     status?: number;
  54  |     invitation?: Record<string, unknown>;
  55  |     viewer?: Record<string, unknown>;
  56  |     error?: string;
  57  |     code?: string;
  58  |   }
  59  | ) {
  60  |   await page.route(`**/api/invitations/${TOKEN}`, async (route: Route) => {
  61  |     const invitation = { ...baseInvitation, ...(opts.invitation ?? {}) };
  62  |     const body = {
  63  |       ok: opts.ok ?? true,
  64  |       error: opts.error,
  65  |       code: opts.code,
  66  |       invitation,
  67  |       viewer: opts.viewer ?? {
  68  |         authenticated: false,
  69  |         email: null,
  70  |         emailMatches: false,
  71  |         alreadyMember: false,
  72  |         workspaceId: null,
  73  |         orgIdentifier: null,
  74  |       },
  75  |     };
  76  |     await route.fulfill({
  77  |       status: opts.status ?? 200,
  78  |       contentType: "application/json",
  79  |       body: JSON.stringify(body),
  80  |     });
  81  |   });
  82  | }
  83  | 
  84  | async function shot(page: Page, name: string) {
  85  |   await page.screenshot({
  86  |     path: path.join(OUT, `${name}.png`),
  87  |     fullPage: true,
  88  |   });
  89  | }
  90  | 
  91  | // Public screens must not use saved auth storage
  92  | test.use({ storageState: { cookies: [], origins: [] } });
  93  | 
  94  | test.describe("Invitation UI review", () => {
  95  |   test("guest pending invite", async ({ page }) => {
  96  |     await mockInvite(page, {
  97  |       viewer: {
  98  |         authenticated: false,
  99  |         email: null,
  100 |         emailMatches: false,
  101 |         alreadyMember: false,
  102 |         workspaceId: null,
  103 |         orgIdentifier: null,
  104 |       },
  105 |     });
> 106 |     await page.goto(`/invite/${TOKEN}`);
      |                ^ Error: page.goto: net::ERR_ABORTED; maybe frame was detached?
  107 |     await expect(page.getByRole("heading", { name: /you're invited/i })).toBeVisible();
  108 |     await expect(page.getByText("Acme Consulting")).toBeVisible();
  109 |     await expect(page.getByText("invitee@example.com")).toBeVisible();
  110 |     await expect(page.getByText("Mumbai Office")).toBeVisible();
  111 |     await expect(page.getByRole("button", { name: /sign in to accept/i })).toBeVisible();
  112 |     await expect(page.getByRole("link", { name: /sign up/i })).toBeVisible();
  113 |     await shot(page, "01-guest-pending");
  114 |   });
  115 | 
  116 |   test("wrong account", async ({ page }) => {
  117 |     await mockInvite(page, {
  118 |       viewer: {
  119 |         authenticated: true,
  120 |         email: "other@example.com",
  121 |         emailMatches: false,
  122 |         alreadyMember: false,
  123 |         workspaceId: null,
  124 |         orgIdentifier: null,
  125 |       },
  126 |     });
  127 |     await page.goto(`/invite/${TOKEN}`);
  128 |     await expect(page.getByRole("heading", { name: /you're invited/i })).toBeVisible();
  129 |     await expect(page.getByText(/wrong account/i)).toBeVisible();
  130 |     await expect(page.getByRole("button", { name: /switch account/i })).toBeVisible();
  131 |     await expect(page.getByRole("link", { name: /stay signed in/i })).toBeVisible();
  132 |     await shot(page, "02-wrong-account");
  133 |   });
  134 | 
  135 |   test("ready to accept", async ({ page }) => {
  136 |     await mockInvite(page, {
  137 |       viewer: {
  138 |         authenticated: true,
  139 |         email: "invitee@example.com",
  140 |         emailMatches: true,
  141 |         alreadyMember: false,
  142 |         workspaceId: null,
  143 |         orgIdentifier: null,
  144 |       },
  145 |     });
  146 |     await page.goto(`/invite/${TOKEN}`);
  147 |     await expect(page.getByRole("button", { name: /accept invitation/i })).toBeVisible();
  148 |     await expect(page.getByRole("button", { name: /^decline$/i })).toBeVisible();
  149 |     await expect(page.getByText(/signed in as/i)).toBeVisible();
  150 |     await shot(page, "03-ready-to-accept");
  151 |   });
  152 | 
  153 |   test("already a member", async ({ page }) => {
  154 |     await mockInvite(page, {
  155 |       viewer: {
  156 |         authenticated: true,
  157 |         email: "invitee@example.com",
  158 |         emailMatches: true,
  159 |         alreadyMember: true,
  160 |         workspaceId: "ws-1",
  161 |         orgIdentifier: "xK9mN2pQ",
  162 |       },
  163 |     });
  164 |     await page.goto(`/invite/${TOKEN}`);
  165 |     await expect(page.getByRole("heading", { name: /already a member/i })).toBeVisible();
  166 |     await expect(page.getByRole("button", { name: /open acme consulting/i })).toBeVisible();
  167 |     await shot(page, "04-already-member");
  168 |   });
  169 | 
  170 |   test("expired invite", async ({ page }) => {
  171 |     await mockInvite(page, {
  172 |       ok: false,
  173 |       status: 410,
  174 |       code: "expired",
  175 |       error: "This invitation has expired",
  176 |       invitation: { status: "expired" },
  177 |       viewer: {
  178 |         authenticated: false,
  179 |         email: null,
  180 |         emailMatches: false,
  181 |         alreadyMember: false,
  182 |         workspaceId: null,
  183 |         orgIdentifier: null,
  184 |       },
  185 |     });
  186 |     await page.goto(`/invite/${TOKEN}`);
  187 |     await expect(page.getByRole("heading", { name: /invitation expired/i })).toBeVisible();
  188 |     await shot(page, "05-expired");
  189 |   });
  190 | 
  191 |   test("invalid invite", async ({ page }) => {
  192 |     await page.route(`**/api/invitations/${TOKEN}`, async (route) => {
  193 |       await route.fulfill({
  194 |         status: 404,
  195 |         contentType: "application/json",
  196 |         body: JSON.stringify({
  197 |           ok: false,
  198 |           error: "Invitation not found",
  199 |           code: "not_found",
  200 |         }),
  201 |       });
  202 |     });
  203 |     await page.goto(`/invite/${TOKEN}`);
  204 |     await expect(page.getByRole("heading", { name: /invalid invitation/i })).toBeVisible();
  205 |     await shot(page, "06-invalid");
  206 |   });
```
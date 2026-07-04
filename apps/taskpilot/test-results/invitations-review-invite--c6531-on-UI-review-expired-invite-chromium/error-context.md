# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: invitations\review-invite-ui.spec.ts >> Invitation UI review >> expired invite
- Location: e2e\invitations\review-invite-ui.spec.ts:170:7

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
  106 |     await page.goto(`/invite/${TOKEN}`);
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
> 186 |     await page.goto(`/invite/${TOKEN}`);
      |                ^ Error: page.goto: net::ERR_ABORTED; maybe frame was detached?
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
  207 | 
  208 |   test("accept success", async ({ page }) => {
  209 |     await mockInvite(page, {
  210 |       viewer: {
  211 |         authenticated: true,
  212 |         email: "invitee@example.com",
  213 |         emailMatches: true,
  214 |         alreadyMember: false,
  215 |         workspaceId: null,
  216 |         orgIdentifier: null,
  217 |       },
  218 |     });
  219 |     await page.route(`**/api/invitations/${TOKEN}/accept`, async (route) => {
  220 |       await route.fulfill({
  221 |         status: 200,
  222 |         contentType: "application/json",
  223 |         body: JSON.stringify({
  224 |           ok: true,
  225 |           membership: {
  226 |             organization: {
  227 |               name: "Acme Consulting",
  228 |               orgIdentifier: "xK9mN2pQ",
  229 |             },
  230 |             workspaceId: "ws-1",
  231 |           },
  232 |         }),
  233 |       });
  234 |     });
  235 |     await page.goto(`/invite/${TOKEN}`);
  236 |     await page.getByRole("button", { name: /accept invitation/i }).click();
  237 |     await expect(page.getByRole("heading", { name: /welcome to the team/i })).toBeVisible();
  238 |     await expect(page.getByRole("button", { name: /open acme consulting/i })).toBeVisible();
  239 |     await shot(page, "07-success");
  240 |   });
  241 | 
  242 |   test("accept error shows inline alert", async ({ page }) => {
  243 |     await mockInvite(page, {
  244 |       viewer: {
  245 |         authenticated: true,
  246 |         email: "invitee@example.com",
  247 |         emailMatches: true,
  248 |         alreadyMember: false,
  249 |         workspaceId: null,
  250 |         orgIdentifier: null,
  251 |       },
  252 |     });
  253 |     await page.route(`**/api/invitations/${TOKEN}/accept`, async (route) => {
  254 |       await route.fulfill({
  255 |         status: 500,
  256 |         contentType: "application/json",
  257 |         body: JSON.stringify({
  258 |           ok: false,
  259 |           error: "Failed to accept invitation",
  260 |           code: "server_error",
  261 |         }),
  262 |       });
  263 |     });
  264 |     await page.goto(`/invite/${TOKEN}`);
  265 |     await page.getByRole("button", { name: /accept invitation/i }).click();
  266 |     await expect(page.getByText(/something went wrong/i)).toBeVisible();
  267 |     await expect(page.getByText(/failed to accept invitation/i)).toBeVisible();
  268 |     // Button must remain usable — not a dead click
  269 |     await expect(page.getByRole("button", { name: /accept invitation/i })).toBeEnabled();
  270 |     await shot(page, "08-accept-error-inline");
  271 |   });
  272 | 
  273 |   test("login with invitation context", async ({ page }) => {
  274 |     await page.goto(
  275 |       `/login?redirect=${encodeURIComponent(`/invite/${TOKEN}`)}&invitation=pending&email=invitee@example.com`
  276 |     );
  277 |     await expect(page.getByText(/pending invitation/i)).toBeVisible();
  278 |     const emailInput = page.locator('input[type="email"], input[name="email"]').first();
  279 |     if (await emailInput.isVisible()) {
  280 |       await expect(emailInput).toHaveValue("invitee@example.com");
  281 |     }
  282 |     await shot(page, "09-login-invite-context");
  283 |   });
  284 | 
  285 |   test("customer portal invite missing token", async ({ page }) => {
  286 |     await page.goto("/invite-customer-portal");
```
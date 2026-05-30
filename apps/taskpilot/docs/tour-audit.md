# Tour Anchor Audit

Contextual product tour registry for authenticated TaskPilot routes. Each route maps to a `tourId` with `data-tour` selectors verified during implementation.

## Registry summary

| tourId | Route | Key selectors |
|--------|-------|---------------|
| `onboarding` | `/onboarding` | `onboarding-welcome`, `onboarding-checklist`, `onboarding-actions` |
| `dashboard` | `/dashboard` | `dashboard-brand`, `dashboard-greeting`, `dashboard-quick-actions`, `dashboard-boards`, aria-labels |
| `board` | `/board/[boardId]` | `board-add-task`, `board-filters`, `board-columns`, aria-labels |
| `reports.hub` | `/reports` | `reports-sidebar`, `reports-catalog` |
| `reports.team-workload` | `/reports/team-workload` | `reports-sidebar`, `reports-workload-filters`, `reports-workload-kpis`, `reports-workload-table` |
| `reports.tasks` | `/reports/tasks` | `reports-sidebar`, `reports-tasks-content` |
| `reports.worklog` | `/reports/worklog` | `reports-sidebar`, `reports-worklog-content` |
| `reports.productivity` | `/reports/productivity` | `reports-sidebar`, `reports-productivity-content` |
| `reports.audit` | `/reports/audit` | `reports-sidebar`, `reports-audit-content` |
| `reports.customers` | `/reports/customers` | `reports-sidebar`, `reports-customers-content` |
| `reports.members` | `/reports/members` | `reports-sidebar`, `reports-members-content` |
| `settings.hub` | `/settings` | `settings-sidebar`, `settings-hero`, `settings-sections` |
| `settings.profile` | `/settings/profile` | `settings-sidebar`, `settings-page-content` |
| `settings.password` | `/settings/password` | `settings-sidebar`, `settings-page-content` |
| `settings.employee-profile` | `/settings/employee-profile` | `settings-sidebar`, `settings-page-content` |
| `settings.organization.hub` | `/settings/organization/hub` | `settings-sidebar`, `settings-page-content` |
| `settings.organization` | `/settings/organization` | `settings-sidebar`, `settings-page-content` |
| `settings.organization.setup` | `/settings/organization/setup` | `settings-sidebar`, `settings-page-content` |
| `settings.organization-structure` | `/settings/organization-structure` | `settings-sidebar`, `settings-page-content` |
| `settings.team` | `/settings/team` | `settings-sidebar`, `settings-page-content` |
| `settings.customers` | `/settings/customers` | `settings-sidebar`, `settings-page-content` |
| `settings.client` | `/settings/client` | `settings-sidebar`, `settings-wip-content` |
| `settings.vendor` | `/settings/vendor` | `settings-sidebar`, `settings-wip-content` |
| `settings.task` | `/settings/task` | `settings-sidebar`, `settings-wip-content` |
| `settings.doc-in-out` | `/settings/doc-in-out` | `settings-sidebar`, `settings-wip-content` |
| `settings.dsc` | `/settings/dsc` | `settings-sidebar`, `settings-wip-content` |
| `settings.licenses` | `/settings/licenses` | `settings-sidebar`, `settings-wip-content` |
| `settings.billing` | `/settings/billing` | `settings-sidebar`, `settings-wip-content` |
| `portal.hub` | `/portal` | `portal-header`, `portal-boards` |
| `portal.board` | `/portal/board/[boardId]` | `portal-board-view`, `board-columns` |
| `profile.standalone` | `/profile/standalone` | `profile-standalone-header`, `profile-standalone-form` |

## Excluded routes

Redirect-only paths have no tour: `/board`, `/board/[id]/workflow`, `/dashboard/workload`, `/settings/workload`, `/settings/team-reports`.

## Playwright verification

- **MCP**: Use Playwright MCP against `http://localhost:3000` with a logged-in session; mock `GET /api/preferences` with `{}` so tours auto-start; clear `sessionStorage` key `taskpilot:tour:v2` between routes.
- **E2E**: Run `yarn workspace taskpilot test:e2e` with `e2e/.auth/user.json` storage state for authenticated smoke tests.

### Last audit (2026-05-30)

Full walkthrough: click **Next** / **Done** on every step (`.driver-popover-next-btn`), assert step count and titles match the registry. Run via Playwright MCP or `e2e/tours/full-tour-walkthrough.spec.ts`.

| Result | Notes |
|--------|-------|
| 31/31 routes | All steps advanced via Next; final step shows Done; overlay dismissed. Total steps walked: 78. |
| `/portal/board/[boardId]` | Redirects to `/portal` when the signed-in user has no customer record; `portal.hub` tour (2 steps) runs instead of `portal.board`. Test with a customer-linked account to verify `portal.board` (2 steps: Read-only board, Task columns). |
| Copy | Step descriptions updated in `src/lib/tour/tours/*` for credentials, WIP modules, org reports sidebar, portal, onboarding, and board menu. |

## Preferences

Per-tour completion: `product_tour.completed[tourId] = true`. Legacy `dashboard_completed` migrates to `dashboard`, `board`, `reports.hub`, `settings.hub`.

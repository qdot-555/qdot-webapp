# API Routes Directory

TaskPilot provides an extensive REST API implemented via Next.js App Router route handlers (`src/app/api/`).

For the comprehensive catalog of all 133 API routes, see the [TaskPilot API Catalog](/api/).

---

## Base URL & Authentication

- **Base URL**: `/api`
- **Authentication**: Supabase HTTP-only session cookie (`sb-access-token`) or `Authorization: Bearer <token>`.
- **Workspace Context**: Injected via `taskpilot_workspace` cookie or `X-Workspace-Id` HTTP header.

---

## Domain Overview

| Domain | Routes Count | Primary Endpoints | Detailed Spec |
|--------|--------------|-------------------|---------------|
| **Authentication** | 9 | `/api/auth/check-email`, `lookup-email`, `otp/send`, `logout`, `/auth/callback` | [Auth API](/api/authentication) |
| **Workspaces** | 6 | `/api/workspaces`, `switch`, `members`, `workload`, `drilldown` | [Workspaces API](/api/workspaces) |
| **Organizations** | 23 | `/api/organizations`, `branches`, `offices`, `members`, `invitations`, `/api/org/[identifier]/switch` | [Organizations API](/api/organizations) |
| **Boards** | 13 | `/api/boards`, `columns`, `columns/reorder`, `clone`, `workflow` | [Boards API](/api/boards) |
| **Tasks** | 28 | `/api/tasks`, `move`, `clone`, `conversation/messages`, `worklogs`, `delegation-*` | [Tasks API](/api/tasks) |
| **Collaboration** | 31 | `/api/organizations/[orgId]/delegation-links`, `collaboration-directory`, `/api/invitations/[token]/accept`, `/api/tasks/[taskId]/collaborations`, `/api/collaborations/board/*` | [Collaboration API](/api/collaboration) |
| **Customers** | 8 | `/api/customers`, `restore`, `tasks`, `invite-portal` | [Customers API](/api/customers) |
| **Client Portal** | 2 | `/api/portal/boards`, `/api/portal/boards/[boardId]` | [Portal API](/api/portal) |
| **Credential Vault** | 14 | `/api/credentials`, `bulk`, `columns`, `types` | [Credentials API](/api/credentials) |
| **Catalogue** | 11 | `/api/catalogue/items`, `/api/catalogue/stock`, `/api/company-profile/price-levels` | [Catalogue API](/api/catalogue) |
| **Marketplace** | 6 | `/api/marketplace/access`, `/api/marketplace/orders` | [Marketplace API](/api/marketplace) |
| **Reports** | 6 | `/api/org/[identifier]/reports/audit`, `customers`, `members`, `productivity`, `tasks`, `worklog` | [Reports API](/api/reports) |
| **Storage & Files** | 13 | `/api/integrations/storage/*`, `/api/org/[identifier]/files/*` | [Storage API](/api/storage-files) |
| **Regulatory** | 20 | `/api/doc-in-out`, `/api/dsc`, `/api/licenses`, `/api/vendors` | [Regulatory API](/api/regulatory) |
| **Notifications** | 5 | `/api/notifications`, `mark-read`, `archive`, `unarchive` | [Notifications API](/api/notifications) |
| **Cron Jobs** | 3 | `/api/cron/recurring-tasks`, `storage-maintenance`, `file-explorer-sync` | [Crons API](/api/crons) |
| **AI & Utilities** | 18 | `/api/help/ask`, `search`, `mentions/search`, `pincode`, `profile`, `company-profile` | [AI & Utilities API](/api/ai-search-utils) |

---

## Detailed Specifications

- [Master API Catalog](/api/)
- [Full Technical API Specification](/technical/api)
- [Proxies & Integrations Architecture](/technical/proxies)

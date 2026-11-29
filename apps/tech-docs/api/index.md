# TaskPilot API Catalog

TaskPilot provides an extensive REST API implemented via Next.js App Router route handlers (`src/app/api/`). All endpoints are type-safe, validated via Zod schemas, scoped by multi-tenant workspace context, and wrapped in standard JSON envelopes.

## Base URLs

- **Development:** `http://localhost:3000/api`
- **Production:** `https://taskpilot.app/api`

## Authentication & Headers

Protected endpoints require an active Supabase session. Workspace-scoped endpoints inspect session state, cookies, or request headers:

```http
Cookie: sb-access-token=<token>; sb-refresh-token=<token>; taskpilot_workspace=<workspace-id>
Authorization: Bearer <token>
X-Workspace-Id: <workspace-id>
Content-Type: application/json
```

## Standard Response Envelopes

### Success (`200 OK` / `201 Created`)
```json
{
  "ok": true,
  "data": { ... }
}
```

### Error (`400 Bad Request`, `401 Unauthorized`, `403 Forbidden`, `404 Not Found`, `429 Rate Limit`, `500 Server Error`)
```json
{
  "ok": false,
  "error": "Error description message"
}
```

---

## Complete API Directory (133 Endpoints)

TaskPilot's 133 API routes are grouped into the following functional domains:

1. [**Authentication & Sessions**](/api/authentication) (9 endpoints) — Login, signup, OTP, password recovery, OAuth redirects, and logout.
2. [**Workspaces & Context**](/api/workspaces) (6 endpoints) — Workspace listing, creation, context switching, members, and workload analysis.
3. [**Organizations & Multi-Tenancy**](/api/organizations) (23 endpoints) — Tenant settings, branch offices, physical offices, member roles, invitations, and deep links.
4. [**Boards & Columns**](/api/boards) (13 endpoints) — Kanban boards, column ordering, board cloning, and workflow automation.
5. [**Tasks & Conversation API v1**](/api/tasks) (28 endpoints) — Task CRUD, moves, cloning, relocation, conversations, attachments, worklogs, and delegations.
6. [**Customers & Client Portal**](/api/customers) (8 endpoints) — Customer records, portal invites, customer-specific tasks, and restoration.
7. [**Client Portal Endpoints**](/api/portal) (2 endpoints) — External client board viewer and task cards.
8. [**Credential Vault**](/api/credentials) (14 endpoints) — Encrypted passwords, dynamic column definitions, credential categories, and bulk CSV operations.
9. [**Catalogue & Inventory**](/api/catalogue) (11 endpoints) — Products, services, stock ledger adjustments, and customer price levels.
10. [**Marketplace & Orders**](/api/marketplace) (6 endpoints) — Add-on templates, access rights, purchase checkout, and order management.
11. [**Reports Engine**](/api/reports) (6 endpoints) — Audit trail, productivity metrics, customer reports, task reports, and time logs.
12. [**Storage & File Explorer**](/api/storage-files) (13 endpoints) — Google Drive BYOS OAuth, FY directories, document indexing, and backfill.
13. [**Regulatory & Compliance**](/api/regulatory) (20 endpoints) — Inward/outward document register (Doc In/Out), DSC tokens, software licenses, and vendor management.
14. [**Notifications**](/api/notifications) (5 endpoints) — Real-time notification feed, mark-as-read, and archiving.
15. [**Scheduled Cron Jobs**](/api/crons) (3 endpoints) — Nightly recurrence, storage cleanup, and Drive folder tree sync.
16. [**AI, Search & Utilities**](/api/ai-search-utils) (18 endpoints) — Gemini AI help assistant, global spotlight search, @mentions, pincode lookup, user profiles, and company profiles.
17. [**Collaboration**](/api/collaboration) (31 endpoints) — Partnership links between organizations, collaborator invitations (with choosing the organization), sharing tasks, partnership boards and update passing.

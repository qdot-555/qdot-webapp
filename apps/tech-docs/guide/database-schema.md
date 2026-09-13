# Database Schema Overview

TaskPilot uses PostgreSQL managed through **Drizzle ORM**. The database is organized into **25 domain-driven schema modules** under `src/db/schema/` rather than a single monolithic file.

## Schema Organization (`src/db/schema/`)

| Domain Area | Schema Files | Description |
|-------------|--------------|-------------|
| **Tenancy & Auth** | `workspaces.ts`, `organizations.ts`, `branches.ts`, `profiles.ts`, `employee-profiles.ts` | Multi-tenant workspaces, orgs, branch memberships, and user profile data |
| **Boards & Tasks** | `boards.ts`, `tasks.ts`, `description.ts`, `task-settings.ts`, `delegation.ts` | Kanban boards, columns, tasks, rich descriptions, and delegation handoffs |
| **Collaboration** | `conversation.ts`, `mentions.ts`, `workload.ts` | Real-time task threads, @mentions, and team capacity tracking |
| **Clients & Vault** | `customers.ts`, `credentials.ts` | Customer management and encrypted credential storage |
| **Compliance & Enterprise** | `licenses.ts`, `dsc.ts`, `doc-register.ts`, `vendors.ts` | Enterprise document registers, digital signatures, and vendor management |
| **Commerce & Storage** | `catalogue.ts`, `marketplace.ts`, `file-explorer.ts`, `storage.ts` | Service catalogue, shop, BYOS Google Drive links, and FY customer file hierarchy |
| **Common & Enums** | `enums.ts`, `user-preferences.ts`, `index.ts` | Postgres enums, user UI preferences, and barrel exports |

---

## Detailed Schema & ER Diagrams

For complete SQL table definitions, relations, foreign keys, and Row-Level Security (RLS) policies:

👉 **[Complete Database Design & Schema Reference](/technical/database)**

---

## Drizzle CLI Quick Commands

```bash
# Generate SQL migrations based on schema diffs
yarn workspace taskpilot drizzle:generate

# Push schema directly to database (development)
yarn workspace taskpilot drizzle:push

# Launch Drizzle Studio GUI (http://local.drizzle.studio)
yarn workspace taskpilot drizzle:studio
```

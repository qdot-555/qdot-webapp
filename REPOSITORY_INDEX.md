# Task Management Repository — Index

**Last indexed:** 2026-02-14

This document is a single entry point to navigate and understand the **task-management** repository (TaskPilot).

---

## Repository at a glance

| Item | Description |
|------|-------------|
| **Name** | TaskPilot — JIRA-like task management web app |
| **Monorepo** | Yarn Workspaces (`apps/*`, `packages/*`) |
| **Main app** | `apps/taskpilot` — Next.js 16, React 19, TypeScript |
| **Docs app** | `apps/docs` — VitePress documentation site |
| **Database** | PostgreSQL (Supabase), Drizzle ORM |
| **Auth** | Supabase Auth (OAuth: Google, Microsoft) |
| **Deploy** | Vercel (`vercel.json` at root) |

---

## Monorepo layout

```
task-management/
├── apps/
│   ├── taskpilot/          # Main Next.js app (~185 src files)
│   └── docs/               # VitePress docs (guide/, api/, features/, technical/)
├── packages/               # Shared packages (future)
├── package.json            # Root: workspaces, scripts (dev, build, lint, test, docs:*)
├── vercel.json
├── README.md
└── REPOSITORY_INDEX.md     # This file
```

**Root scripts:** `yarn dev` | `yarn build` | `yarn start` | `yarn lint` | `yarn typecheck` | `yarn test` | `yarn docs:dev` | `yarn docs:build` | `yarn docs:preview`

---

## Main app: `apps/taskpilot`

### Tech stack (summary)

- **Framework:** Next.js 16 (App Router), React 19
- **Language:** TypeScript (strict)
- **Styling:** Tailwind CSS 4, shadcn/ui (Radix), `components.json`
- **Data:** Drizzle ORM, Supabase (PostgreSQL + Auth)
- **State:** Zustand, TanStack Query
- **Forms/validation:** React Hook Form, Zod
- **Drag-and-drop:** @dnd-kit (core, sortable, modifiers)
- **Other:** Framer Motion, Lucide icons, Sonner (toasts), Sentry, Upstash Redis (rate limit), Nodemailer (SMTP)

### Source structure (`apps/taskpilot/src/`)

| Path | Purpose |
|------|--------|
| `app/` | Next.js App Router: pages, layouts, API routes |
| `app/(auth)/` | Login, signup (route group) |
| `app/api/` | API route handlers (see API index below) |
| `app/board/`, `app/board/[boardId]/` | Kanban board UI |
| `app/dashboard/` | Dashboard |
| `app/org/[identifier]/` | Org-scoped entry (deep link) |
| `app/settings/` | Settings: profile, team, organization, customers, credentials, etc. |
| `app/invite/[token]/` | Invitation accept/decline |
| `app/onboarding/` | Onboarding flow |
| `components/` | React components (ui/, auth/, workspace/, credentials/, etc.) |
| `config/` | app-drawer-config, settings-navigation |
| `data/` | DB connection, repositories, devStore |
| `db/` | Drizzle schema (`schema.ts`), RLS, seed SQL |
| `lib/` | auth, supabase client/server, hooks, validations, utils, middleware |
| `types/` | Centralized types (`src/types/index.ts`) |

### API routes (`apps/taskpilot/src/app/api/`)

| Route prefix | Purpose |
|--------------|--------|
| `_templates/` | API route template + README (copy for new endpoints) |
| `auth/check-email`, `auth/lookup-email` | Auth helpers |
| `signup` | User registration |
| `profile` | User profile CRUD |
| `company-profile` | Company profile |
| `workspaces`, `workspaces/[workspaceId]/switch` | Workspaces & switch |
| `org/[identifier]/switch` | Switch org by identifier |
| `organizations`, `organizations/[orgId]` | Org CRUD |
| `organizations/[orgId]/invitations`, `.../invitations/[invitationId]` | Invitations |
| `organizations/[orgId]/members`, `.../members/bulk`, `.../members/[memberId]`, `.../members/[memberId]/branches` | Members & branch assignment |
| `organizations/[orgId]/branches`, `.../branches/[branchId]`, `.../branches/reorder` | Branches |
| `organizations/[orgId]/offices`, `.../offices/[officeId]` | Offices |
| `organizations/[orgId]/deletion-check` | Org deletion pre-check |
| `invitations`, `invitations/[token]`, `.../accept`, `.../decline` | Invitation accept/decline |
| `tasks`, `tasks/[taskId]`, `tasks/move` | Tasks & Kanban move |
| `credentials`, `credentials/bulk`, `credentials/[credentialId]` | Credentials |
| `credentials/columns`, `credentials/columns/[columnId]` | Credential columns |
| `customers`, `customers/[customerId]` | Customers |

**Conventions:** Auth via `getServerUser()` / `getUserContext()`, workspace-scoped queries, Zod validation, types from `@/types`, template in `_templates/route.template.ts`.

### Key app pages (App Router)

- `/` — Landing
- `/(auth)/login`, `/(auth)/signup`
- `/dashboard` — Dashboard
- `/board`, `/board/[boardId]` — Kanban
- `/org/[identifier]` — Org entry
- `/invite/[token]` — Invitation
- `/onboarding` — Onboarding
- `/settings`, `/settings/profile`, `/settings/team`, `/settings/organization`, `/settings/organization/hub`, `/settings/organization/setup`, `/settings/organization-structure`, `/settings/customers`, `/settings/password`, `/settings/billing`, etc.
- `/profile/standalone`, `/about`

### Database (Drizzle schema summary)

**Location:** `apps/taskpilot/src/db/schema.ts`

**Core tables:**  
`workspaces`, `organizations`, `invitations`, `memberships`, `boards`, `columns`, `tasks`, `comments`, `auditLog`, `profiles`, `companyProfiles`, `branches`, `branchMemberships`, `invitationBranches`, `customers`, `credentialColumns`, `credentials` (and related).

**Important:** Multi-tenancy is enforced via `workspaceId` (and where relevant `orgId`). All tenant-scoped queries must filter by workspace/org. See `docs/MULTI_TENANCY_SPEC.md` and `docs/AI_QUICK_REFERENCE.md`.

**Migrations:** `apps/taskpilot/drizzle/`, `drizzle.config.ts`. Commands: `yarn workspace taskpilot drizzle:generate`, `drizzle:push`, `db:seed`, `db:rls`.

---

## Documentation map

| Audience | Start here |
|----------|------------|
| **Anyone** | `README.md` — quick start, env, scripts |
| **AI / agents** | `apps/taskpilot/docs/AI_QUICK_REFERENCE.md` |
| **Developers** | `apps/taskpilot/docs/TECHNICAL_OVERVIEW.md` |
| **Multi-tenancy** | `apps/taskpilot/docs/MULTI_TENANCY_SPEC.md` |
| **Full doc index** | `apps/taskpilot/docs/INDEX.md` (by category, task, reading order) |

**Other docs (under `apps/taskpilot/docs/`):**  
`AI_AGENT_GUIDELINES.md`, `AI_CODE_REVIEW_CHECKLIST.md`, `IMPLEMENTATION_SUMMARY.md`, `ORGANIZATION_DELETION.md`, `BRANCH_OFFICE_MIGRATION.md`, etc.

**VitePress site:** `apps/docs/` — run `yarn docs:dev` for guide, API, features, technical docs.

---

## Development quick reference

- **Env:** `apps/taskpilot/.env.local` (see `README.md` for vars). Use `DEV_MODE=true` for local without DB.
- **Install:** `yarn install` (from repo root).
- **Run app:** `yarn dev` → http://localhost:3000
- **Run docs:** `yarn docs:dev` → docs dev server
- **Lint/typecheck:** `yarn lint`, `yarn typecheck`
- **Tests:** `yarn test` (Vitest in taskpilot)
- **New API route:** Copy `apps/taskpilot/src/app/api/_templates/route.template.ts` and follow `_templates/README.md` and `AI_QUICK_REFERENCE.md`.

---

## File counts (approximate)

| Area | Count |
|------|--------|
| `apps/taskpilot/src` (all files) | ~185 |
| API route files (`route.ts`) | 36 |
| App Router pages (`page.tsx`) | 29 |
| Config/docs (root + taskpilot docs) | 50+ |

This index is intended for humans and AI assistants to quickly orient in the repository. For deeper guidance, use the docs referenced above and the in-repo `INDEX.md` and `AI_QUICK_REFERENCE.md`.

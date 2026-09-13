# What is TaskPilot?

TaskPilot is a modern, multi-tenant task management and enterprise operations platform designed for teams and professionals who need clarity without complexity.

## Key Capabilities

TaskPilot supports both personal workspaces and enterprise organization workspaces with comprehensive capabilities:

| Domain | Description | Learn More |
|---------|-------------|------------|
| 🏢 **Workspaces & Multi-Tenancy** | Personal and organization workspaces with data isolation | [Workspaces](/features/workspaces) |
| 🔐 **Authentication & Security** | Supabase Auth, Google/Microsoft SSO, Phone OTP, and TOTP MFA | [Authentication](/features/authentication) |
| 📋 **Kanban Boards** | @dnd-kit drag-and-drop boards, configurable stages, and sorting | [Kanban Boards](/features/kanban-boards) |
| ✅ **Task Management** | Multi-assignees, delegation with handoff reasons, and time logs | [Tasks](/features/tasks) |
| 📊 **Organization Statistics** | Live member, branch, and board counters in workspace switcher | [Organization Statistics](/features/organization-statistics) |
| 👤 **Profiles & Compliance** | Personal & Company PAN verification via Setu, GSTIN auto-fill | [Profiles](/features/profiles) |
| 🛠️ **Extended Subsystems** | Credential Vault, Customer Portal, Catalogue, Doc In/Out, DSC | [Extended Subsystems](/features/subsystems) |

---

## Technical Stack

| Technology | Purpose | Version |
|------------|---------|---------|
| **Next.js** | React Framework (App Router, Server Actions) | 16.3.5 |
| **React** | Component & UI rendering | 19.3.0 |
| **TypeScript** | Strict compile-time typing | 5.8+ |
| **Tailwind CSS** | Styling engine | 4.x |
| **Supabase** | Authentication, Session management, Storage | SSR 0.12.7 / JS 2.116.0 |
| **Drizzle ORM** | Type-safe PostgreSQL queries and migrations | 0.45.1 |
| **Zustand** | Client-side reactive UI state | 5.0.15 |
| **React Query** | Server state caching & mutation sync | 5.x |
| **@dnd-kit** | Accessible drag-and-drop physics | 6.3.1 |

---

## Monorepo Architecture

```
task-management/
├── apps/
│   ├── taskpilot/          # Main Next.js 16 core web application
│   │   ├── src/
│   │   │   ├── app/        # Next.js App Router (pages & REST API routes)
│   │   │   ├── components/ # Feature-based UI components
│   │   │   ├── db/schema/  # 25 modular Drizzle ORM schema files
│   │   │   ├── lib/        # Utility libraries, Setu, Google Drive BYOS
│   │   │   ├── types/      # TypeScript type definitions
│   │   │   └── proxy.ts    # Route proxy and session protection
│   │   ├── drizzle/        # SQL migration files
│   │   └── tests/          # Vitest and Playwright test suites
│   ├── tech-docs/          # Developer technical documentation (this site)
│   └── app-docs/           # User-facing product help & onboarding guide
└── packages/               # Shared packages (future monorepo libraries)
```

---

## Getting Started

To install dependencies and start developing locally, proceed to the [Getting Started Guide](/guide/getting-started).

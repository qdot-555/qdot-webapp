# Architecture Overview

TaskPilot is built with a feature-driven, modular architecture designed for high scalability, multi-tenancy, and rapid developer iteration.

## System Highlights

- **Framework**: [Next.js 16](https://nextjs.org/) App Router with React 19 and Server Actions / API route handlers.
- **Multi-Tenancy**: Hybrid isolation model supporting single-user personal workspaces and enterprise multi-member organization workspaces with branch hierarchies.
- **Database & ORM**: PostgreSQL hosted on Supabase, managed via [Drizzle ORM](https://orm.drizzle.team/) across 25 modular schema files (`src/db/schema/`).
- **Security & Authorization**: Three-tier security architecture consisting of Supabase Auth (Layer 1), Route Handlers & Proxy checks (Layer 2), and Database Row-Level Security (Layer 3).
- **Client State**: Zustand stores for local workspace contexts combined with TanStack React Query for cached server state.

---

## Detailed Technical Documentation

For complete diagrams, request flow lifecycles, and architecture decision records (ADRs), see:

👉 **[Complete Architecture Specification](/technical/architecture)**

---

## Codebase Map

```
apps/taskpilot/src/
├── app/                  # Next.js App Router (pages, layouts, API routes)
│   ├── (auth)/ & auth/   # Authentication flows (Email, SSO, OTP, MFA)
│   ├── api/              # RESTful API route handlers
│   ├── board/            # Kanban board views
│   ├── catalogue/        # Products & services catalogue
│   ├── dashboard/        # Operations dashboard
│   ├── files/            # Customer file explorer
│   ├── marketplace/      # Marketplace & service shop
│   ├── org/              # Organization management
│   ├── portal/           # External client portal
│   ├── reports/          # Analytics & reporting hub
│   └── settings/         # Profile, credentials, and org settings
├── components/           # Feature & shared UI components
├── config/               # Application configuration constants
├── data/                 # In-memory dev mode repositories
├── db/
│   ├── schema/           # 25 modular Drizzle schema definitions
│   └── index.ts          # Database client connection
├── lib/                  # Utility functions, verification, and storage integrations
├── types/                # TypeScript type declarations
└── proxy.ts              # Route protection and workspace proxy logic
```

# Architecture & Technical Stack

This document provides a comprehensive overview of TaskPilot's architecture, technology choices, and code organization.

## System Architecture

TaskPilot follows a **feature-based, layered architecture** with clear separation of concerns:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              CLIENT LAYER                                    │
├─────────────────────────────────────────────────────────────────────────────┤
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐    │
│  │   Login/     │  │  Workspace   │  │   Board/     │  │   Settings   │    │
│  │   Signup     │  │   Switcher   │  │   Tasks      │  │   Pages      │    │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘    │
│         │                 │                 │                 │             │
│         └─────────────────┼─────────────────┼─────────────────┘             │
│                           │                 │                                │
│                     ┌─────▼─────────────────▼─────┐                         │
│                     │   Workspace Context Store   │                         │
│                     │   (Zustand + Cookie Sync)   │                         │
│                     └─────────────┬───────────────┘                         │
└───────────────────────────────────┼─────────────────────────────────────────┘
                                    │
┌───────────────────────────────────▼─────────────────────────────────────────┐
│                              API LAYER                                       │
├─────────────────────────────────────────────────────────────────────────────┤
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │                    Workspace Context Middleware                      │   │
│  │   • Validates workspace access on every request                     │   │
│  │   • Injects workspace_id into request context                       │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                   │                                         │
│  ┌────────────┐ ┌────────────┐ ┌──┴─────────┐ ┌────────────┐              │
│  │/api/auth/* │ │/api/orgs/* │ │/api/work-  │ │/api/tasks  │              │
│  │            │ │            │ │   spaces/* │ │            │              │
│  └────────────┘ └────────────┘ └────────────┘ └────────────┘              │
└─────────────────────────────────────────────────────────────────────────────┘
                                    │
┌───────────────────────────────────▼─────────────────────────────────────────┐
│                           DATABASE LAYER                                     │
├─────────────────────────────────────────────────────────────────────────────┤
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │                    Row Level Security (RLS)                          │   │
│  │   • Workspace-scoped access control                                 │   │
│  │   • Role-based permissions within workspace                         │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                                                             │
│  ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐              │
│  │ workspaces │ │   orgs     │ │memberships │ │invitations │              │
│  └────────────┘ └────────────┘ └────────────┘ └────────────┘              │
│  ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐              │
│  │   boards   │ │   tasks    │ │  profiles  │ │  branches  │              │
│  └────────────┘ └────────────┘ └────────────┘ └────────────┘              │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Technology Stack

### Core Framework

| Technology | Version | Purpose | Rationale |
|------------|---------|---------|-----------|
| **Next.js** | 16.1.1 | React framework | Industry-leading with App Router, server components, Turbopack |
| **React** | 19.1.0 | UI library | Latest with concurrent features and server components |
| **TypeScript** | 5.9.3 | Type safety | Strict mode enabled, catches errors at compile time |

### Database & ORM

| Technology | Version | Purpose | Rationale |
|------------|---------|---------|-----------|
| **Supabase** | 2.89.0 | Backend-as-a-Service | PostgreSQL, Auth, RLS, real-time support |
| **Drizzle ORM** | 0.45.1 | Database ORM | Type-safe SQL, lightweight (~7KB vs Prisma's ~4MB) |
| **PostgreSQL** | - | Database | Via Supabase, excellent for complex queries |

### Authentication & Security

| Technology | Version | Purpose | Rationale |
|------------|---------|---------|-----------|
| **@supabase/ssr** | 0.8.0 | Server-side auth | Proper session handling in App Router |
| **@upstash/ratelimit** | 2.0.6 | Rate limiting | Serverless-friendly with Redis backend |
| **@upstash/redis** | 1.35.4 | Redis client | Edge-optimized for rate limiting |

### UI Components & Styling

| Technology | Version | Purpose | Rationale |
|------------|---------|---------|-----------|
| **Tailwind CSS** | 4 | Styling | Utility-first, CSS-first config in v4 |
| **Radix UI** | Various | Headless components | Accessible, unstyled primitives |
| **Framer Motion** | 12.23.26 | Animations | Declarative, production-ready |
| **Lucide React** | 0.544.0 | Icons | Modern, tree-shakeable |

### Drag and Drop

| Technology | Version | Purpose | Rationale |
|------------|---------|---------|-----------|
| **@dnd-kit/core** | 6.3.1 | DnD framework | Modern, replaces deprecated react-beautiful-dnd |
| **@dnd-kit/sortable** | 10.0.0 | Sortable lists | First-party extension |

### State Management & Data Fetching

| Technology | Version | Purpose | Rationale |
|------------|---------|---------|-----------|
| **@tanstack/react-query** | 5.90.12 | Server state | Industry standard for caching |
| **Zustand** | 5.0.9 | Client state | Lightweight, simpler than Redux |

### Forms & Validation

| Technology | Version | Purpose | Rationale |
|------------|---------|---------|-----------|
| **react-hook-form** | 7.63.0 | Form management | Performant, minimal re-renders |
| **Zod** | 4.1.11 | Validation | TypeScript-first, excellent inference |

### Testing & Quality

| Technology | Version | Purpose |
|------------|---------|---------|
| **Vitest** | 3.2.4 | Test runner |
| **Testing Library** | 16.3.0 | Component testing |
| **MSW** | 2.11.3 | API mocking |
| **ESLint** | 9 | Linting |
| **Prettier** | 3.6.2 | Formatting |

## Project Structure

```
apps/taskpilot/
├── src/
│   ├── app/                    # Next.js App Router
│   │   ├── (auth)/             # Authentication route group
│   │   │   ├── login/          # Login page
│   │   │   └── signup/         # Signup page
│   │   ├── api/                # API Route Handlers
│   │   │   ├── _templates/     # Route templates for consistency
│   │   │   ├── auth/           # Auth endpoints
│   │   │   ├── organizations/  # Organization CRUD + members
│   │   │   ├── workspaces/     # Workspace management
│   │   │   ├── tasks/          # Task CRUD + move
│   │   │   ├── profile/        # User profile
│   │   │   └── company-profile/# Company profile
│   │   ├── auth/               # Auth callbacks
│   │   ├── board/              # Kanban board pages
│   │   │   └── [boardId]/      # Dynamic board with DnD
│   │   ├── dashboard/          # Main dashboard
│   │   ├── onboarding/         # User onboarding flow
│   │   ├── settings/           # Settings pages
│   │   ├── globals.css         # Global Tailwind styles
│   │   ├── layout.tsx          # Root layout
│   │   └── providers.tsx       # Context providers
│   │
│   ├── components/             # React Components
│   │   ├── ui/                 # shadcn/ui base components
│   │   │   ├── button.tsx
│   │   │   ├── card.tsx
│   │   │   ├── dialog.tsx
│   │   │   └── ...
│   │   ├── HeaderActions.tsx   # Header navigation
│   │   └── ProfileModal.tsx    # Profile management
│   │
│   ├── data/                   # Data Access Layer
│   │   ├── repositories/       # Repository pattern
│   │   │   └── taskRepo.ts     # Task data access
│   │   ├── devStore.ts         # In-memory dev storage
│   │   └── store.ts            # Drizzle DB connection
│   │
│   ├── db/                     # Database Layer
│   │   ├── schema/             # 25 Modular Drizzle schema definitions
│   │   │   ├── boards.ts, tasks.ts, credentials.ts, customers.ts, ...
│   │   │   └── index.ts        # Re-exports all domain schemas
│   │   ├── rls.sql             # Row Level Security policies
│   │   └── seed.sql            # Seed data
│   │
│   ├── lib/                    # Utilities & Config
│   │   ├── supabase/
│   │   │   ├── client.ts       # Browser Supabase client
│   │   │   └── server.ts       # Server Supabase client
│   │   ├── auth.ts             # Auth utilities
│   │   ├── workspace-middleware.ts  # Workspace context
│   │   ├── ratelimit.ts        # Rate limiting
│   │   └── utils.ts            # General utilities
│   │
│   ├── proxy.ts                # Next.js proxy (session refresh)
│   └── types/                  # TypeScript types
│
├── tests/                      # Test Files
│   ├── api/                    # API route tests
│   ├── lib/                    # Utility tests
│   ├── mocks/                  # Test mocks
│   ├── helpers/                # Test utilities
│   └── setup.ts                # Test setup
│
├── scripts/                    # Utility Scripts
│   ├── apply-rls.ts            # Apply RLS policies
│   ├── migrate.ts              # Database migrations
│   ├── seed.ts                 # Seed data
│   └── seed-columns-tasks.ts   # Seed boards
│
├── drizzle/                    # Database Migrations
│   ├── 0000_*.sql              # Initial migration
│   ├── 0001_*.sql              # Subsequent migrations
│   └── meta/                   # Migration metadata
│
├── docs/                       # Internal documentation
│
└── Configuration Files
    ├── drizzle.config.ts       # Drizzle Kit config
    ├── next.config.ts          # Next.js config
    ├── tsconfig.json           # TypeScript config
    ├── vitest.config.ts        # Vitest config
    └── eslint.config.mjs       # ESLint config
```

## Architectural Decisions

### 1. Next.js App Router over Pages Router

**Decision:** Use the new App Router with React Server Components

**Rationale:**
- Better performance through server-side rendering by default
- Simplified data fetching with async components
- Nested layouts and parallel routes
- Built-in loading and error states
- Future-proof architecture

### 2. Drizzle ORM over Prisma

**Decision:** Use Drizzle ORM for database access

**Rationale:**
- Smaller bundle size (~7KB vs ~4MB for Prisma)
- Direct SQL-like syntax with type safety
- Better performance (closer to raw SQL)
- No external binary dependencies
- Simpler migration workflow

### 3. Workspace-Based Multi-Tenancy

**Decision:** Implement multi-tenancy at the workspace level

**Rationale:**
- Supports both personal and organization workspaces
- Clean data isolation via `workspaceId` on all tables
- RLS policies enforce isolation at database level
- Simple context switching for users with multiple workspaces

### 4. dnd-kit over react-beautiful-dnd

**Decision:** Use @dnd-kit for drag-and-drop

**Rationale:**
- react-beautiful-dnd is deprecated/unmaintained
- dnd-kit has modern React support
- Better TypeScript support
- Touch and keyboard accessibility built-in

### 5. Supabase for Authentication & Database

**Decision:** Use Supabase as the backend platform

**Rationale:**
- Built-in OAuth support (Google, Microsoft)
- Row Level Security (RLS) integration
- PostgreSQL with real-time capabilities
- Managed infrastructure reduces ops burden
- Excellent developer experience

## Request Flow

```
1. Browser Request
       │
       ▼
2. Next.js Proxy (src/proxy.ts)
   • Refresh Supabase session
   • Extract user from JWT
       │
       ▼
3. API Route Handler
   • Call getServerUser() for auth check
   • Call getUserContext() for workspace context
   • Validate with Zod schemas
       │
       ▼
4. Business Logic
   • Apply workspace filters
   • Execute Drizzle queries
   • RLS provides additional protection
       │
       ▼
5. Response
   • Consistent { ok, data/error } format
   • Proper HTTP status codes
```

## Configuration

### Environment Variables

```env
# Supabase Configuration
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# Database (for Drizzle migrations)
DATABASE_URL=postgresql://...

# Rate Limiting (Upstash Redis)
UPSTASH_REDIS_REST_URL=https://...
UPSTASH_REDIS_REST_TOKEN=...

# Error Monitoring (Sentry)
SENTRY_DSN=https://...
```

### Development vs Production

| Aspect | Development | Production |
|--------|-------------|------------|
| **Build** | `next dev --turbopack` | `next build && next start` |
| **Database** | Supabase dev branch or local | Supabase production |
| **Auth** | Local testing with dev users | Full OAuth enabled |
| **Rate Limiting** | Relaxed or disabled | Strict limits |
| **Error Tracking** | Console logging | Sentry integration |

## Related Documentation

- [Database Design](/technical/database) - Schema and RLS details
- [API Reference](/technical/api) - Endpoint specifications
- [Security](/technical/security) - Auth and permissions
- [Development Guide](/technical/development) - Setup and workflow


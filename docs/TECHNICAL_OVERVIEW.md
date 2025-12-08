# TaskPilot - Technical Overview

This document provides a comprehensive technical overview of the TaskPilot codebase for developers joining the project.

## 📋 Table of Contents

- [Architecture Overview](#architecture-overview)
- [Folder Structure](#folder-structure)
- [Features Summary](#features-summary)
- [Dependencies & Libraries](#dependencies--libraries)
- [Architectural Decisions](#architectural-decisions)
- [Development Workflow](#development-workflow)

---

## Architecture Overview

TaskPilot is a modern task management application built using a **feature-based, layered architecture** with clear separation of concerns:

```
┌─────────────────────────────────────────────────────────────┐
│                     Presentation Layer                       │
│        (Next.js App Router Pages & React Components)        │
├─────────────────────────────────────────────────────────────┤
│                       API Layer                              │
│              (Next.js API Routes - /api/*)                   │
├─────────────────────────────────────────────────────────────┤
│                     Domain Layer                             │
│            (Business Logic & Services)                       │
├─────────────────────────────────────────────────────────────┤
│                     Data Layer                               │
│           (Repositories & Database Access)                   │
├─────────────────────────────────────────────────────────────┤
│                   Infrastructure Layer                       │
│        (Database, Auth, Redis, Error Monitoring)            │
└─────────────────────────────────────────────────────────────┘
```

### Key Architectural Principles

1. **Server-First Rendering**: Uses Next.js App Router with React Server Components for optimal performance
2. **Type Safety**: Full TypeScript coverage with strict mode enabled
3. **Database Abstraction**: Drizzle ORM provides type-safe database access
4. **Authentication**: Supabase Auth with support for OAuth providers (Google, Microsoft)
5. **Development Mode**: Built-in dev mode with in-memory storage for quick local development

---

## Folder Structure

```
task-management/
├── src/
│   ├── app/                    # Next.js App Router
│   │   ├── (auth)/             # Authentication route group
│   │   │   └── login/          # Login page with OAuth support
│   │   ├── api/                # API Route Handlers
│   │   │   ├── company-profile/# Company profile CRUD
│   │   │   ├── profile/        # User profile CRUD
│   │   │   └── tasks/          # Task management endpoints
│   │   │       ├── [taskId]/   # Individual task operations
│   │   │       └── move/       # Task drag-and-drop persistence
│   │   ├── board/              # Kanban board pages
│   │   │   └── [boardId]/      # Dynamic board page with drag-drop
│   │   ├── dashboard/          # Main dashboard
│   │   ├── logout/             # Logout handler
│   │   ├── settings/           # User & company settings
│   │   ├── globals.css         # Global styles (Tailwind)
│   │   ├── layout.tsx          # Root layout with providers
│   │   ├── page.tsx            # Landing page
│   │   └── providers.tsx       # Global context providers
│   │
│   ├── components/             # React Components
│   │   ├── ui/                 # Base UI components (shadcn/ui)
│   │   │   ├── avatar.tsx
│   │   │   ├── badge.tsx
│   │   │   ├── button.tsx
│   │   │   ├── card.tsx
│   │   │   ├── dialog.tsx
│   │   │   ├── dropdown-menu.tsx
│   │   │   ├── input.tsx
│   │   │   ├── label.tsx
│   │   │   ├── select.tsx
│   │   │   ├── sheet.tsx
│   │   │   ├── skeleton.tsx
│   │   │   ├── tabs.tsx
│   │   │   ├── textarea.tsx
│   │   │   └── tooltip.tsx
│   │   ├── HeaderActions.tsx   # Header navigation actions
│   │   └── ProfileModal.tsx    # User profile modal
│   │
│   ├── data/                   # Data Access Layer
│   │   ├── repositories/       # Repository pattern implementations
│   │   │   └── taskRepo.ts     # Task data access
│   │   ├── devStore.ts         # In-memory store for dev mode
│   │   └── store.ts            # Drizzle DB connection
│   │
│   ├── db/                     # Database Schema & SQL
│   │   ├── schema.ts           # Drizzle schema definitions
│   │   ├── rls.sql             # Row Level Security policies
│   │   └── seed.sql            # Initial seed data
│   │
│   ├── domain/                 # Business Logic
│   │   └── task/
│   │       └── service.ts      # Task business logic
│   │
│   └── lib/                    # Utilities & Configurations
│       ├── supabase/
│       │   ├── client.ts       # Browser Supabase client
│       │   └── server.ts       # Server Supabase client
│       ├── auth.ts             # Authentication helpers
│       ├── ratelimit.ts        # Rate limiting config
│       ├── redis.ts            # Upstash Redis client
│       ├── sentry.ts           # Sentry error monitoring
│       └── utils.ts            # General utilities (cn, etc.)
│
├── tests/                      # Test Files
│   └── smoke.test.ts           # Basic smoke tests
│
├── scripts/                    # Utility Scripts
│   ├── apply-rls.ts            # Apply RLS policies
│   ├── check-demo.ts           # Demo data verification
│   ├── migrate.ts              # Database migrations
│   ├── seed-columns-tasks.ts   # Seed columns and tasks
│   └── seed.ts                 # Main seeding script
│
├── drizzle/                    # Database Migrations
│   ├── 0000_mature_gambit.sql
│   ├── 0001_wild_umar.sql
│   └── meta/                   # Migration metadata
│
├── public/                     # Static Assets
│
├── Configuration Files
│   ├── drizzle.config.ts       # Drizzle Kit configuration
│   ├── next.config.ts          # Next.js configuration
│   ├── tsconfig.json           # TypeScript configuration
│   ├── postcss.config.mjs      # PostCSS configuration
│   ├── eslint.config.mjs       # ESLint configuration
│   └── components.json         # shadcn/ui configuration
│
└── docs/                       # Documentation
    └── TECHNICAL_OVERVIEW.md   # This file
```

---

## Features Summary

### Implemented Features

| Feature | Description | Location |
|---------|-------------|----------|
| **Kanban Board** | Drag-and-drop task boards with columns | `src/app/board/[boardId]/` |
| **Task CRUD** | Create, read, update, delete tasks | `src/app/api/tasks/` |
| **Drag & Drop** | Move tasks between columns with persistence | `BoardClient.tsx`, `/api/tasks/move` |
| **Authentication** | Login with email/phone + OAuth (Google, Microsoft) | `src/app/(auth)/login/` |
| **User Profiles** | Personal profile management | `src/app/settings/ProfileForm.tsx` |
| **Company Profiles** | Organization profile management | `src/app/settings/CompanyProfileForm.tsx` |
| **Dev Mode** | In-memory storage for local development | `src/data/devStore.ts` |
| **Rate Limiting** | API rate limiting via Upstash Redis | `src/lib/ratelimit.ts` |
| **Error Monitoring** | Sentry integration for error tracking | `src/lib/sentry.ts` |

### Database Schema

The application uses PostgreSQL with the following main entities:

```
organizations ──< memberships >── users (auth.users)
     │
     └──< boards ──< columns ──< tasks
              │                    │
              │                    └──< comments
              │
              └── company_profiles

audit_log (tracks all entity changes)
profiles (user profile data)
```

**Key Tables:**
- `organizations` - Multi-tenant organization support
- `boards` - Kanban boards belonging to organizations
- `columns` - Board columns (e.g., To Do, In Progress, Done)
- `tasks` - Individual tasks with priority, assignee, due dates
- `profiles` - User profile information
- `company_profiles` - Organization profile information

---

## Dependencies & Libraries

### Core Framework

| Library | Version | Purpose | Why Chosen |
|---------|---------|---------|------------|
| **Next.js** | ^15.3.6 | React framework with App Router | Industry-leading React framework with excellent DX, built-in API routes, server components, and optimized production builds. Turbopack provides blazing-fast development. |
| **React** | 19.1.0 | UI library | Latest React with concurrent features, server components support, and improved performance |
| **TypeScript** | ^5 | Type safety | Essential for large-scale applications, catches errors at compile time, improves IDE support |

### Database & ORM

| Library | Version | Purpose | Why Chosen |
|---------|---------|---------|------------|
| **Drizzle ORM** | ^0.44.5 | TypeScript ORM | Type-safe SQL with excellent TypeScript integration. Lightweight, fast, and supports migrations. Chosen over Prisma for better performance and smaller bundle size |
| **drizzle-kit** | ^0.31.5 | Migration tooling | Official Drizzle migration and schema management tool |
| **postgres** | ^3.4.7 | PostgreSQL driver | Modern, fast PostgreSQL driver for Node.js. Better performance than pg for prepared statements |
| **pg** | ^8.16.3 | PostgreSQL driver | Legacy driver, used as fallback for certain operations |

### Authentication & Security

| Library | Version | Purpose | Why Chosen |
|---------|---------|---------|------------|
| **@supabase/supabase-js** | ^2.58.0 | Supabase client | Full-featured BaaS with built-in auth, real-time, and PostgreSQL |
| **@supabase/ssr** | ^0.7.0 | Server-side Supabase | Proper server-side session handling in Next.js App Router |
| **@supabase/auth-helpers-nextjs** | ^0.10.0 | Auth integration | Streamlines Supabase auth with Next.js, handles cookies and sessions |
| **@upstash/ratelimit** | ^2.0.6 | Rate limiting | Serverless-friendly rate limiting with Redis backend |
| **@upstash/redis** | ^1.35.4 | Redis client | Serverless Redis client, works with Upstash's edge-optimized infrastructure |

### UI Components & Styling

| Library | Version | Purpose | Why Chosen |
|---------|---------|---------|------------|
| **Tailwind CSS** | ^4 | Utility-first CSS | Rapid UI development with consistent design system. v4 brings CSS-first configuration and improved performance |
| **@radix-ui/react-*** | Various | Headless UI primitives | Unstyled, accessible components (Dialog, Dropdown, Select, etc.). Best-in-class accessibility |
| **class-variance-authority** | ^0.7.1 | Component variants | Type-safe component variant management, works great with Tailwind |
| **clsx** | ^2.1.1 | Class merging | Conditional class name construction |
| **tailwind-merge** | ^3.3.1 | Tailwind class merging | Intelligent merging of Tailwind classes to avoid conflicts |
| **lucide-react** | ^0.544.0 | Icons | Modern, consistent icon library with tree-shaking support |
| **react-icons** | ^5.5.0 | Additional icons | Comprehensive icon collection (used for OAuth provider icons) |
| **tw-animate-css** | ^1.4.0 | Animations | Pre-built Tailwind animation utilities |

### Drag and Drop

| Library | Version | Purpose | Why Chosen |
|---------|---------|---------|------------|
| **@dnd-kit/core** | ^6.3.1 | DnD framework | Modern, performant drag-and-drop. Chosen over react-beautiful-dnd (deprecated) for active maintenance and better customization |
| **@dnd-kit/sortable** | ^10.0.0 | Sortable lists | First-party sortable extension for dnd-kit |
| **@dnd-kit/modifiers** | ^9.0.0 | DnD modifiers | Constraint modifiers for drag behavior |

### State Management & Data Fetching

| Library | Version | Purpose | Why Chosen |
|---------|---------|---------|------------|
| **@tanstack/react-query** | ^5.90.2 | Server state management | Industry standard for server state, caching, and synchronization. Excellent devtools |
| **@tanstack/react-query-devtools** | ^5.90.2 | Query debugging | Development tools for inspecting queries |
| **zustand** | ^5.0.8 | Client state | Lightweight, flexible state management. Simpler than Redux, more powerful than Context |

### Forms & Validation

| Library | Version | Purpose | Why Chosen |
|---------|---------|---------|------------|
| **react-hook-form** | ^7.63.0 | Form management | Performant forms with minimal re-renders. Excellent TypeScript support |
| **@hookform/resolvers** | ^5.2.2 | Validation integration | Connects react-hook-form with Zod |
| **zod** | ^4.1.11 | Schema validation | TypeScript-first validation with excellent inference. Used for API validation too |

### Animation

| Library | Version | Purpose | Why Chosen |
|---------|---------|---------|------------|
| **framer-motion** | ^12.23.22 | Animations | Production-ready motion library with declarative API. Used for smooth UI transitions |

### Utilities

| Library | Version | Purpose | Why Chosen |
|---------|---------|---------|------------|
| **date-fns** | ^4.1.0 | Date manipulation | Modular, tree-shakeable date library. Lighter than moment.js |
| **sonner** | ^2.0.7 | Toast notifications | Beautiful, minimal toast component with excellent DX |
| **next-themes** | ^0.4.6 | Theme switching | Proper dark mode handling with Next.js App Router |

### Monitoring & Error Tracking

| Library | Version | Purpose | Why Chosen |
|---------|---------|---------|------------|
| **@sentry/nextjs** | ^10.15.0 | Error monitoring | Industry-leading error tracking with excellent Next.js integration |

### Development Dependencies

| Library | Version | Purpose |
|---------|---------|---------|
| **Vitest** | ^3.2.4 | Test runner with Vite's speed |
| **@testing-library/react** | ^16.3.0 | React component testing |
| **@testing-library/jest-dom** | ^6.8.0 | DOM matchers |
| **@testing-library/user-event** | ^14.6.1 | User interaction simulation |
| **msw** | ^2.11.3 | API mocking for tests |
| **ESLint** | ^9 | Code linting |
| **Prettier** | ^3.6.2 | Code formatting |
| **Husky** | ^9.1.7 | Git hooks |
| **lint-staged** | ^16.2.1 | Run linters on staged files |
| **tsx** | ^4.20.6 | TypeScript execution |
| **jsdom** | ^27.0.0 | DOM environment for tests |

---

## Architectural Decisions

### 1. Next.js App Router over Pages Router

**Decision:** Use the new App Router with React Server Components

**Rationale:**
- Better performance through server-side rendering by default
- Simplified data fetching with async components
- Nested layouts and parallel routes
- Built-in loading and error states
- Future-proof architecture (Pages Router is legacy)

### 2. Drizzle ORM over Prisma

**Decision:** Use Drizzle ORM for database access

**Rationale:**
- Smaller bundle size (~7KB vs ~4MB for Prisma)
- Direct SQL-like syntax with type safety
- Better performance (closer to raw SQL)
- No external binary dependencies
- Simpler migration workflow

### 3. dnd-kit over react-beautiful-dnd

**Decision:** Use dnd-kit for drag-and-drop functionality

**Rationale:**
- react-beautiful-dnd is deprecated and unmaintained
- dnd-kit is actively maintained with modern React support
- Better TypeScript support
- More flexible and customizable
- Supports touch devices and keyboard navigation

### 4. Supabase for Authentication

**Decision:** Use Supabase Auth with OAuth providers

**Rationale:**
- Built-in OAuth support (Google, Microsoft, etc.)
- Row Level Security (RLS) integration
- Managed infrastructure
- Real-time capabilities for future features
- PostgreSQL as the database

### 5. Development Mode with In-Memory Storage

**Decision:** Implement DEV_MODE with in-memory data storage

**Rationale:**
- Allows developers to start immediately without database setup
- Faster development iteration
- Enables offline development
- Simplifies onboarding for new developers

---

## Development Workflow

### Code Quality

The project uses automated code quality tools:

```bash
# Lint check (runs on commit via husky)
npm run lint

# Type check
npm run typecheck

# Run tests
npm run test
```

### Git Hooks (Husky + lint-staged)

On every commit:
1. ESLint runs on staged `.ts` and `.tsx` files
2. TypeScript compiler checks types
3. Commit is blocked if either fails

### Testing Strategy

```bash
# Run all tests once
npm run test

# Watch mode during development
npm run test:watch

# Coverage report
npm run coverage
```

### Database Migrations

```bash
# Generate migration from schema changes
npm run drizzle:generate

# Push changes to database
npm run drizzle:push

# Seed demo data
npm run db:seed
```

---

## Getting Help

For questions about specific features or architectural decisions, refer to:

1. This technical documentation
2. Inline code comments
3. The [README.md](../README.md) for setup instructions
4. Next.js and library documentation (linked in README)


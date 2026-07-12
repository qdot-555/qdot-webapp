# AI Agent Development Guidelines

**Version:** 1.0  
**Created:** 2026-01-03  
**Purpose:** Guidelines to help AI coding assistants work effectively with the TaskPilot codebase

---

## Table of Contents

1. [Quick Reference](#quick-reference)
2. [Architecture Patterns](#architecture-patterns)
3. [Code Organization](#code-organization)
4. [API Development Standards](#api-development-standards)
5. [Type Safety & Validation](#type-safety--validation)
6. [Database & Multi-Tenancy](#database--multi-tenancy)
7. [Testing Requirements](#testing-requirements)
8. [Common Pitfalls](#common-pitfalls)

---

## Quick Reference

### Essential Files to Review Before Making Changes

| Task Type | Files to Check First |
|-----------|---------------------|
| **API Endpoint** | `docs/MULTI_TENANCY_SPEC.md`, `src/lib/auth.ts`, existing API routes |
| **Database Schema** | `src/db/schema.ts`, `docs/MULTI_TENANCY_SPEC.md` (RLS section) |
| **Authentication** | `src/lib/auth.ts`, `src/middleware.ts`, `src/lib/workspace-middleware.ts` |
| **UI Component** | `src/components/ui/`, `docs/TECHNICAL_OVERVIEW.md` |
| **Multi-Tenancy** | `docs/MULTI_TENANCY_SPEC.md`, `src/lib/workspace-middleware.ts` |

### Project Structure at a Glance

```
src/
├── app/                    # Next.js App Router (pages + API routes)
│   ├── api/               # API endpoints (follow REST conventions)
│   ├── (auth)/            # Auth pages (login, signup)
│   ├── board/             # Kanban board pages
│   ├── dashboard/         # Dashboard pages
│   └── settings/          # Settings pages
├── components/            # React components
│   └── ui/               # shadcn/ui base components (DO NOT modify directly)
├── data/                  # Data access layer
│   ├── repositories/     # Repository pattern implementations
│   └── store.ts          # Drizzle DB connection
├── db/                    # Database schema & migrations
│   └── schema.ts         # Single source of truth for DB schema
├── domain/                # Business logic (service layer)
├── lib/                   # Utilities & shared code
│   ├── auth.ts           # Authentication helpers
│   ├── workspace-middleware.ts  # Multi-tenancy context
│   ├── validations/      # Zod schemas & validators
│   └── hooks/            # React hooks
└── middleware.ts          # Next.js middleware (auth session refresh)
```

---

## Architecture Patterns

### 1. Layered Architecture

TaskPilot follows a **strict layered architecture**. Always respect these boundaries:

```
┌─────────────────────────────────────┐
│  Presentation Layer (UI/Pages)     │  ← React components, pages
├─────────────────────────────────────┤
│  API Layer (Route Handlers)        │  ← Next.js API routes
├─────────────────────────────────────┤
│  Domain Layer (Business Logic)     │  ← Services (src/domain/)
├─────────────────────────────────────┤
│  Data Layer (Repositories)         │  ← Data access (src/data/)
├─────────────────────────────────────┤
│  Database (PostgreSQL + Drizzle)   │  ← Schema (src/db/schema.ts)
└─────────────────────────────────────┘
```

**Rules:**
- ✅ API routes can call domain services
- ✅ Domain services call repositories
- ✅ Repositories interact with database
- ❌ API routes should NOT directly query database (use repositories/services)
- ❌ UI components should NOT import from `src/data/` or `src/domain/`

### 2. Multi-Tenancy Architecture

**CRITICAL:** Every data operation MUST be workspace-scoped.

```typescript
// ❌ WRONG - No workspace isolation
const tasks = await db.select().from(tasks).where(eq(tasks.boardId, boardId));

// ✅ CORRECT - Workspace-scoped
const tasks = await db
  .select()
  .from(tasks)
  .where(and(
    eq(tasks.workspaceId, workspaceId),  // Always filter by workspace
    eq(tasks.boardId, boardId)
  ));
```

**See:** `docs/MULTI_TENANCY_SPEC.md` for complete multi-tenancy patterns.

---

## Code Organization

### File Naming Conventions

| Type | Convention | Example |
|------|-----------|---------|
| **React Components** | PascalCase | `BoardClient.tsx`, `TaskCard.tsx` |
| **API Routes** | lowercase | `route.ts`, `[taskId]/route.ts` |
| **Utilities** | kebab-case | `workspace-middleware.ts`, `user-setup.ts` |
| **Types/Interfaces** | PascalCase | `UserContext`, `WorkspaceContext` |
| **Hooks** | camelCase with `use` prefix | `useWorkspaces.ts`, `useInvitations.ts` |

### Component Organization

**Client vs Server Components:**
- Files with `"use client"` directive are Client Components (can use hooks, browser APIs)
- Files without directive are Server Components (can directly access database, auth)
- **Rule:** Keep Server Components as the default; only use Client Components when needed

**When to use Client Components:**
- Interactive features (onClick, onChange, etc.)
- React hooks (useState, useEffect, etc.)
- Browser APIs (localStorage, window, etc.)
- Third-party libraries that require browser context

**When to use Server Components:**
- Data fetching from database
- Authentication checks
- Static content rendering
- SEO-critical pages

---

## API Development Standards

### 1. Standard API Response Format

**ALL API endpoints MUST follow this response structure:**

```typescript
// Success response
interface SuccessResponse<T> {
  ok: true;
  data?: T;  // Optional: actual response data
  [key: string]: unknown;  // Allow additional fields like 'task', 'workspace', etc.
}

// Error response
interface ErrorResponse {
  ok: false;
  error: string;  // Human-readable error message
}

// Example usage
export async function GET(req: NextRequest) {
  try {
    const data = await fetchData();
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: "Failed to fetch data" },
      { status: 500 }
    );
  }
}
```

### 2. Authentication Pattern

**EVERY API route MUST start with authentication:**

```typescript
import { getServerUser } from "@/lib/auth";

export async function GET(req: NextRequest) {
  // Step 1: Authenticate
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 }
    );
  }

  // Step 2: Your logic here
  // ...
}
```

### 3. Workspace Context Pattern

**For workspace-scoped operations, use workspace middleware:**

```typescript
import { getServerUser, getUserContext } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  // Get user context with active workspace
  const ctx = await getUserContext();
  if (!ctx?.activeWorkspace) {
    return NextResponse.json(
      { ok: false, error: "No active workspace" },
      { status: 400 }
    );
  }

  // Use workspace context for queries
  const workspaceId = ctx.activeWorkspace.id;
  const boards = await db
    .select()
    .from(boards)
    .where(eq(boards.workspaceId, workspaceId));

  return NextResponse.json({ ok: true, boards });
}
```

### 4. Input Validation Pattern

**ALWAYS validate input with Zod schemas:**

```typescript
import { z } from "zod";

// Define schema at top of file
const CreateTaskSchema = z.object({
  boardId: z.string().uuid("Invalid board ID"),
  columnId: z.string().uuid("Invalid column ID"),
  title: z.string().min(1, "Title is required").max(200, "Title too long"),
  description: z.string().max(4000, "Description too long").optional().nullable(),
});

export async function POST(req: NextRequest) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  // Parse and validate JSON
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  // Validate with Zod
  const parse = CreateTaskSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  const { boardId, columnId, title, description } = parse.data;
  // ... rest of logic
}
```

### 5. Error Handling Pattern

```typescript
export async function POST(req: NextRequest) {
  try {
    // Your logic here
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    console.error("Error in POST /api/endpoint:", error);

    // Provide specific error messages when possible
    const errorMessage = error instanceof Error
      ? error.message
      : "An unexpected error occurred";

    return NextResponse.json(
      { ok: false, error: errorMessage },
      { status: 500 }
    );
  }
}
```

---

## Type Safety & Validation

### 1. Type Definitions Location

| Type Category | Location | Example |
|---------------|----------|---------|
| **Database Types** | Inferred from `src/db/schema.ts` | `typeof tasks.$inferSelect` |
| **API Request/Response** | Co-located with API route or in `src/lib/validations/` | `CreateTaskSchema` |
| **UI Component Props** | In component file | `interface TaskCardProps` |
| **Shared Business Types** | `src/lib/validations/` or `src/domain/` | `UserContext`, `WorkspaceContext` |
| **Hook Return Types** | In hook file | `interface UseWorkspacesResult` |

### 2. Zod Schema Patterns

**Create Zod schemas for ALL external input:**

```typescript
// ✅ GOOD - Comprehensive validation
const CreateBoardSchema = z.object({
  name: z.string()
    .min(1, "Board name is required")
    .max(100, "Board name must be less than 100 characters"),
  workspaceId: z.string().uuid("Invalid workspace ID"),
  description: z.string()
    .max(500, "Description too long")
    .optional()
    .nullable(),
});

// ❌ BAD - No validation
function createBoard(data: any) {
  // Dangerous - no validation!
}
```

### 3. TypeScript Strict Mode

**The project uses TypeScript strict mode. Follow these rules:**

- ✅ Always define return types for functions
- ✅ Use `null` for intentional absence, `undefined` for uninitialized
- ✅ Avoid `any` type - use `unknown` and type guards instead
- ✅ Use discriminated unions for complex state
- ❌ Never use `@ts-ignore` or `@ts-expect-error` without explanation

```typescript
// ✅ GOOD
async function getWorkspace(id: string): Promise<Workspace | null> {
  const result = await db.select().from(workspaces).where(eq(workspaces.id, id));
  return result[0] || null;
}

// ❌ BAD
async function getWorkspace(id: string) {  // No return type
  const result: any = await db.select()...;  // Using 'any'
  return result[0];  // Could be undefined
}
```

---

## Database & Multi-Tenancy

### 1. Database Schema Rules

**CRITICAL: `src/db/schema.ts` is the single source of truth.**

**Before modifying schema:**
1. Check `docs/MULTI_TENANCY_SPEC.md` for architectural decisions
2. Ensure changes maintain workspace isolation
3. Add appropriate indexes for query performance
4. Update RLS policies if needed

**Schema modification checklist:**
- [ ] Does this table need `workspaceId` for isolation?
- [ ] Does this table need `orgId` for backward compatibility?
- [ ] Are indexes added for foreign keys and common queries?
- [ ] Are enums defined for constrained values?
- [ ] Is `createdAt`/`updatedAt` included for audit trail?

### 2. Multi-Tenancy Isolation

**Every workspace-scoped table MUST have:**

```typescript
export const myTable = pgTable(
  "my_table",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    workspaceId: uuid("workspace_id").notNull(),  // ← REQUIRED for isolation
    orgId: uuid("org_id"),  // ← Optional: for backward compatibility
    // ... other fields
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_my_table_workspace").on(t.workspaceId),  // ← REQUIRED index
    // ... other indexes
  ]
);
```

### 3. Query Patterns

**ALWAYS filter by workspace:**

```typescript
// ✅ CORRECT - Workspace-scoped query
const tasks = await db
  .select()
  .from(tasks)
  .where(and(
    eq(tasks.workspaceId, workspaceId),  // Always include this
    eq(tasks.boardId, boardId)
  ))
  .orderBy(asc(tasks.position));

// ❌ WRONG - Missing workspace filter (security vulnerability!)
const tasks = await db
  .select()
  .from(tasks)
  .where(eq(tasks.boardId, boardId));
```

### 4. Row Level Security (RLS)

**RLS policies are defined in `src/db/rls.sql`.**

When adding new tables:
1. Enable RLS: `alter table public.my_table enable row level security;`
2. Create read policy: Check workspace membership
3. Create write policy: Check workspace membership + role permissions

**Example RLS policy:**
```sql
-- Read policy: User must be workspace member
create policy my_table_read on public.my_table
  for select using (
    exists(
      select 1 from public.workspaces w
      left join public.memberships m on m.org_id = w.org_id
      where w.id = my_table.workspace_id
      and (
        w.owner_user_id = auth.uid()  -- Personal workspace owner
        or (m.user_id = auth.uid() and m.status = 'active')  -- Org member
      )
    )
  );
```

### 5. Database Migrations

**Use Drizzle Kit for schema changes:**

```bash
# 1. Modify src/db/schema.ts
# 2. Generate migration
yarn workspace taskpilot drizzle:generate

# 3. Review generated SQL in drizzle/ folder
# 4. Apply migration
yarn workspace taskpilot drizzle:push

# 5. Update RLS policies if needed
yarn workspace taskpilot db:rls
```

---

## Testing Requirements

### 1. Test File Organization

```
tests/
├── api/                    # API endpoint tests
│   ├── workspaces.test.ts
│   ├── organizations.test.ts
│   └── invitations.test.ts
├── lib/                    # Utility function tests
│   └── workspace-middleware.test.ts
├── helpers/                # Test helpers
│   └── request.ts
├── mocks/                  # Mock data and functions
│   ├── auth.ts
│   └── database.ts
└── setup.ts               # Test setup and global config
```

### 2. Testing Patterns

**API Route Testing:**

```typescript
import { describe, it, expect } from "vitest";

describe("POST /api/workspaces", () => {
  it("should create personal workspace for authenticated user", async () => {
    // Arrange
    const mockUser = { id: "user-123", email: "test@example.com" };
    const workspaceData = { name: "My Workspace" };

    // Act
    const response = await createWorkspace(mockUser, workspaceData);

    // Assert
    expect(response.ok).toBe(true);
    expect(response.workspace?.type).toBe("personal");
    expect(response.workspace?.name).toBe("My Workspace");
  });

  it("should return 401 for unauthenticated requests", async () => {
    // Test authentication requirement
  });

  it("should validate workspace name length", async () => {
    // Test validation
  });
});
```

### 3. Test Coverage Requirements

**Minimum coverage for new code:**
- API routes: 80%+ coverage
- Business logic (domain layer): 90%+ coverage
- Utilities: 85%+ coverage

**Run tests:**
```bash
yarn test              # Run all tests
yarn workspace taskpilot test:watch    # Watch mode
yarn workspace taskpilot coverage      # Generate coverage report
```

### 4. What to Test

**✅ Always test:**
- Authentication/authorization logic
- Input validation (Zod schemas)
- Workspace isolation (multi-tenancy)
- Error handling
- Edge cases (empty arrays, null values, etc.)

**❌ Don't test:**
- Third-party library internals
- Database driver functionality
- Next.js framework behavior

---

## Common Pitfalls

### 1. Multi-Tenancy Violations

**❌ CRITICAL ERROR - Missing workspace filter:**
```typescript
// This allows cross-workspace data leakage!
const task = await db.select().from(tasks).where(eq(tasks.id, taskId));
```

**✅ CORRECT:**
```typescript
const task = await db
  .select()
  .from(tasks)
  .where(and(
    eq(tasks.id, taskId),
    eq(tasks.workspaceId, workspaceId)  // Always include workspace filter
  ));
```

### 2. Authentication Bypass

**❌ WRONG - No auth check:**
```typescript
export async function GET(req: NextRequest) {
  const data = await db.select().from(tasks);  // Anyone can access!
  return NextResponse.json({ ok: true, data });
}
```

**✅ CORRECT:**
```typescript
export async function GET(req: NextRequest) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  // ... rest of logic
}
```

### 3. Missing Input Validation

**❌ WRONG - Trusting user input:**
```typescript
export async function POST(req: NextRequest) {
  const { title, boardId } = await req.json();  // No validation!
  await db.insert(tasks).values({ title, boardId });
}
```

**✅ CORRECT:**
```typescript
const CreateTaskSchema = z.object({
  title: z.string().min(1).max(200),
  boardId: z.string().uuid(),
});

export async function POST(req: NextRequest) {
  const json = await req.json();
  const parse = CreateTaskSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message },
      { status: 400 }
    );
  }
  // ... use parse.data
}
```

### 4. Inconsistent Error Responses

**❌ WRONG - Inconsistent format:**
```typescript
// Different error formats in different endpoints
return NextResponse.json({ error: "Not found" });  // Missing 'ok' field
return NextResponse.json({ success: false, message: "Error" });  // Wrong field names
```

**✅ CORRECT:**
```typescript
// Always use { ok: false, error: string }
return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
```

### 5. Direct Database Access from UI

**❌ WRONG - UI component importing database:**
```typescript
// In a client component
import { db } from "@/data/store";  // ❌ Never do this!

function MyComponent() {
  const tasks = await db.select().from(tasks);  // Won't work in browser!
}
```

**✅ CORRECT - Use API routes:**
```typescript
// In a client component
function MyComponent() {
  const { data } = useQuery({
    queryKey: ["tasks"],
    queryFn: async () => {
      const res = await fetch("/api/tasks");
      return res.json();
    },
  });
}
```

### 6. Modifying shadcn/ui Components

**❌ WRONG - Editing base UI components:**
```typescript
// Editing src/components/ui/button.tsx directly
// This breaks future updates from shadcn/ui
```

**✅ CORRECT - Compose or extend:**
```typescript
// Create a new component that uses the base component
import { Button } from "@/components/ui/button";

export function PrimaryButton({ children, ...props }) {
  return (
    <Button className="bg-primary text-white" {...props}>
      {children}
    </Button>
  );
}
```

---

## Checklist for AI Agents

Before submitting code changes, verify:

### Authentication & Authorization
- [ ] API route starts with `getServerUser()` check
- [ ] Workspace context is validated for workspace-scoped operations
- [ ] User permissions are checked (owner/admin/member/viewer)

### Multi-Tenancy
- [ ] All queries include `workspaceId` filter
- [ ] New tables have `workspaceId` column and index
- [ ] RLS policies are updated if schema changed

### Input Validation
- [ ] Zod schema defined for all external input
- [ ] Schema includes appropriate constraints (min/max length, format, etc.)
- [ ] Validation errors return helpful messages

### Type Safety
- [ ] All functions have explicit return types
- [ ] No use of `any` type (use `unknown` with type guards)
- [ ] TypeScript strict mode passes with no errors

### Error Handling
- [ ] All API routes have try-catch blocks
- [ ] Errors are logged with `console.error`
- [ ] Error responses follow `{ ok: false, error: string }` format
- [ ] Appropriate HTTP status codes used (401, 403, 404, 500, etc.)

### Testing
- [ ] Unit tests added for new business logic
- [ ] API endpoint tests cover success and error cases
- [ ] Edge cases tested (null, empty, invalid input)
- [ ] Tests pass: `yarn test`

### Code Quality
- [ ] TypeScript compiles: `yarn typecheck`
- [ ] Linting passes: `yarn lint`
- [ ] Code follows existing patterns in similar files
- [ ] Comments added for complex logic

### Documentation
- [ ] JSDoc comments for public functions
- [ ] README updated if new features added
- [ ] MULTI_TENANCY_SPEC.md updated if multi-tenancy logic changed

---

## Quick Command Reference

```bash
# Development
yarn dev              # Start dev server with Turbopack
yarn build            # Production build
yarn start            # Start production server

# Code Quality
yarn lint             # Run ESLint
yarn typecheck        # TypeScript type checking

# Testing
yarn test                 # Run all tests
yarn workspace taskpilot test:watch       # Watch mode
yarn workspace taskpilot coverage         # Generate coverage report

# Database
yarn workspace taskpilot drizzle:generate # Generate migration from schema changes
yarn workspace taskpilot drizzle:push     # Apply migrations to database
yarn workspace taskpilot db:rls           # Apply RLS policies
yarn workspace taskpilot db:seed          # Seed database with sample data
```

---

## Additional Resources

- **Architecture:** `docs/TECHNICAL_OVERVIEW.md`
- **Multi-Tenancy:** `docs/MULTI_TENANCY_SPEC.md`
- **Database Schema:** `src/db/schema.ts`
- **API Patterns:** Review existing routes in `src/app/api/`
- **Component Patterns:** Review existing components in `src/components/`

---

**Remember:** When in doubt, follow the patterns established in existing code. Consistency is more important than perfection.



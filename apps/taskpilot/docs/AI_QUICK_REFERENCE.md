# AI Agent Quick Reference Card

**🚀 Start here when working on TaskPilot**

---

## Before You Start

### 1. Read These Files First
- `docs/AI_AGENT_GUIDELINES.md` - Complete development guidelines
- `docs/MULTI_TENANCY_SPEC.md` - Multi-tenancy architecture
- `docs/TECHNICAL_OVERVIEW.md` - Project overview
- `docs/NOTIFICATIONS.md` - Independent notification service + SDK (required for any alerts)

### Notifications (critical)

```typescript
// ✅ CORRECT — after domain commit only
await createNotifications([{ recipientUserId, type, title, meta, recipientKind }]);

// ❌ WRONG — never insert notifications or call web-push from TaskPilot
await db.insert(notifications).values({ ... });
await webpush.sendNotification(...);
```

Service: `apps/notification-service`. SDK: `@taskpilot/notification-sdk`.

### 2. Understand the Architecture

```
┌─────────────────────────────────────┐
│  UI Components (React)              │
├─────────────────────────────────────┤
│  API Routes (Next.js)               │  ← You'll work here most
├─────────────────────────────────────┤
│  Domain Services (Business Logic)  │
├─────────────────────────────────────┤
│  Repositories (Data Access)         │
├─────────────────────────────────────┤
│  Database (PostgreSQL + Drizzle)    │
└─────────────────────────────────────┘
```

---

## Critical Rules (NEVER VIOLATE)

### 🔒 Security & Multi-Tenancy

```typescript
// ❌ WRONG - Security vulnerability!
const tasks = await db.select().from(tasks).where(eq(tasks.boardId, boardId));

// ✅ CORRECT - Always filter by workspace
const tasks = await db
  .select()
  .from(tasks)
  .where(and(
    eq(tasks.workspaceId, workspaceId),  // ← REQUIRED
    eq(tasks.boardId, boardId)
  ));
```

### 🔐 Authentication

```typescript
// ❌ WRONG - No auth check
export async function GET(req: NextRequest) {
  const data = await db.select().from(tasks);
  return NextResponse.json({ ok: true, data });
}

// ✅ CORRECT - Always authenticate first
export async function GET(req: NextRequest) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  // ... rest of logic
}
```

### ✅ Input Validation

```typescript
// ❌ WRONG - No validation
const { title } = await req.json();

// ✅ CORRECT - Always use Zod
const Schema = z.object({
  title: z.string().min(1).max(200),
});
const parse = Schema.safeParse(await req.json());
if (!parse.success) {
  return NextResponse.json(
    { ok: false, error: parse.error.issues[0]?.message },
    { status: 400 }
  );
}
```

---

## Common Patterns

### API Route Template

```typescript
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser, getUserContext } from "@/lib/auth";
import { db } from "@/data/store";
import { and, eq } from "drizzle-orm";

const Schema = z.object({
  name: z.string().min(1).max(100),
});

export async function POST(req: NextRequest) {
  // 1. Authenticate
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  // 2. Get workspace context
  const ctx = await getUserContext();
  if (!ctx?.activeWorkspace) {
    return NextResponse.json({ ok: false, error: "No active workspace" }, { status: 400 });
  }

  // 3. Validate input
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = Schema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  // 4. Execute logic
  try {
    const workspaceId = ctx.activeWorkspace.id;
    const [created] = await db
      .insert(yourTable)
      .values({
        workspaceId,  // ← Always include
        ...parse.data,
      })
      .returning();

    return NextResponse.json({ ok: true, data: created });
  } catch (error) {
    console.error("Error:", error);
    return NextResponse.json({ ok: false, error: "Failed to create" }, { status: 500 });
  }
}
```

### Database Query Pattern

```typescript
// Always include workspace filter
const items = await db
  .select()
  .from(table)
  .where(and(
    eq(table.workspaceId, workspaceId),  // ← Required
    // ... other filters
  ))
  .orderBy(asc(table.createdAt));
```

### Zod Schema Pattern

```typescript
const CreateSchema = z.object({
  name: z.string().min(1, "Name is required").max(100, "Name too long"),
  description: z.string().max(500, "Description too long").optional().nullable(),
  email: z.string().email("Invalid email"),
  workspaceId: z.string().uuid("Invalid workspace ID"),
});
```

---

## File Locations

| Need to... | Look in... |
|------------|-----------|
| Create API endpoint | `src/app/api/` |
| Add database table | `src/db/schema.ts` |
| Add validation | `src/lib/validations/` |
| Add auth helper | `src/lib/auth.ts` |
| Add UI component | `src/components/` |
| Add React hook | `src/lib/hooks/` |
| Add test | `tests/api/` or `tests/lib/` |

---

## Response Format

**Always use this format:**

```typescript
// Success
return NextResponse.json({
  ok: true,
  data: yourData,  // or any other fields
});

// Error
return NextResponse.json(
  { ok: false, error: "Human-readable message" },
  { status: 400 }  // or 401, 403, 404, 500
);
```

---

## Checklist Before Submitting

- [ ] API route has `getServerUser()` check
- [ ] All queries include `workspaceId` filter
- [ ] Input validated with Zod schema
- [ ] Error responses use `{ ok: false, error: string }` format
- [ ] TypeScript compiles: `yarn typecheck`
- [ ] Tests pass: `yarn test`
- [ ] No `any` types used
- [ ] Functions have return types
- [ ] Complex logic has comments

---

## Common Imports

```typescript
// API Routes
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser, getUserContext } from "@/lib/auth";
import { db } from "@/data/store";
import { and, eq, or, asc, desc } from "drizzle-orm";

// Database Schema
import { tasks, boards, columns, workspaces } from "@/db/schema";

// Client Components
import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
```

---

## Need Help?

1. **Architecture questions:** Read `docs/MULTI_TENANCY_SPEC.md`
2. **API patterns:** Check existing routes in `src/app/api/`
3. **Type definitions:** Look in `src/lib/auth.ts` and `src/db/schema.ts`
4. **Validation:** See `src/lib/validations/`
5. **Testing:** Review `tests/api/` examples

---

## Remember

- **Security first:** Always authenticate and validate workspace access
- **Type safety:** Use TypeScript strict mode, no `any` types
- **Consistency:** Follow existing patterns in similar files
- **Testing:** Write tests for new features
- **Documentation:** Add JSDoc comments for complex functions

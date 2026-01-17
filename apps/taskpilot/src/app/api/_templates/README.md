# API Route Templates

This directory contains templates for creating new API routes in TaskPilot.

## Quick Start

1. **Copy the template:**
   ```bash
   cp src/app/api/_templates/route.template.ts src/app/api/your-endpoint/route.ts
   ```

2. **Replace placeholders:**
   - `yourTable` → Your actual database table (e.g., `tasks`, `boards`)
   - Update Zod schemas for your specific data
   - Modify response types as needed

3. **Remove unused handlers:**
   - If you only need GET, delete POST/PATCH/DELETE
   - Keep only what you need

## Template Features

The template includes:

✅ **Authentication** - `getServerUser()` check in every handler
✅ **Workspace Context** - `getUserContext()` for multi-tenant operations
✅ **Input Validation** - Zod schemas with helpful error messages
✅ **Workspace Isolation** - All queries filter by `workspaceId`
✅ **Error Handling** - Consistent `{ ok, error }` response format
✅ **Type Safety** - TypeScript types and ApiResponse wrapper
✅ **Documentation** - JSDoc comments and inline notes

## Example: Creating a Tags Endpoint

```typescript
// src/app/api/tags/route.ts

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser, getUserContext } from "@/lib/auth";
import { db } from "@/data/store";
import { tags } from "@/db/schema";  // ← Your table
import { and, eq } from "drizzle-orm";
import type { ApiResponse } from "@/types";

// Define your schema
const CreateTagSchema = z.object({
  name: z.string().min(1).max(50),
  color: z.string().regex(/^#[0-9A-F]{6}$/i),
});

export async function GET(req: NextRequest): Promise<NextResponse<ApiResponse>> {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await getUserContext();
  if (!ctx?.activeWorkspace) {
    return NextResponse.json({ ok: false, error: "No active workspace" }, { status: 400 });
  }

  try {
    const workspaceId = ctx.activeWorkspace.id;
    
    const allTags = await db
      .select()
      .from(tags)
      .where(eq(tags.workspaceId, workspaceId));  // ← Always filter by workspace

    return NextResponse.json({ ok: true, data: allTags });
  } catch (error) {
    console.error("Error fetching tags:", error);
    return NextResponse.json({ ok: false, error: "Failed to fetch tags" }, { status: 500 });
  }
}

export async function POST(req: NextRequest): Promise<NextResponse<ApiResponse>> {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await getUserContext();
  if (!ctx?.activeWorkspace) {
    return NextResponse.json({ ok: false, error: "No active workspace" }, { status: 400 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = CreateTagSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  try {
    const workspaceId = ctx.activeWorkspace.id;
    
    const [created] = await db
      .insert(tags)
      .values({
        workspaceId,  // ← Always include workspace
        ...parse.data,
      })
      .returning();

    return NextResponse.json({ ok: true, data: created }, { status: 201 });
  } catch (error) {
    console.error("Error creating tag:", error);
    return NextResponse.json({ ok: false, error: "Failed to create tag" }, { status: 500 });
  }
}
```

## Critical Patterns

### 1. Always Authenticate

```typescript
const user = await getServerUser();
if (!user) {
  return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
}
```

### 2. Always Get Workspace Context

```typescript
const ctx = await getUserContext();
if (!ctx?.activeWorkspace) {
  return NextResponse.json({ ok: false, error: "No active workspace" }, { status: 400 });
}
```

### 3. Always Validate Input

```typescript
const parse = YourSchema.safeParse(json);
if (!parse.success) {
  return NextResponse.json(
    { ok: false, error: parse.error.issues[0]?.message || "Validation failed" },
    { status: 400 }
  );
}
```

### 4. Always Filter by Workspace

```typescript
// SELECT
const items = await db
  .select()
  .from(table)
  .where(eq(table.workspaceId, workspaceId));  // ← REQUIRED

// INSERT
await db.insert(table).values({ workspaceId, ...data });  // ← REQUIRED

// UPDATE
await db.update(table).set(data).where(and(
  eq(table.id, id),
  eq(table.workspaceId, workspaceId)  // ← REQUIRED
));

// DELETE
await db.delete(table).where(and(
  eq(table.id, id),
  eq(table.workspaceId, workspaceId)  // ← REQUIRED
));
```

## Resources

- **[AI Quick Reference](../../../../docs/AI_QUICK_REFERENCE.md)** - Quick patterns
- **[AI Agent Guidelines](../../../../docs/AI_AGENT_GUIDELINES.md)** - Complete guidelines
- **[Code Review Checklist](../../../../docs/AI_CODE_REVIEW_CHECKLIST.md)** - Pre-submission checklist

## Common Mistakes to Avoid

❌ **Missing workspace filter**
```typescript
// WRONG - Security vulnerability!
const tasks = await db.select().from(tasks).where(eq(tasks.boardId, boardId));
```

✅ **Correct**
```typescript
const tasks = await db.select().from(tasks).where(and(
  eq(tasks.workspaceId, workspaceId),
  eq(tasks.boardId, boardId)
));
```

---

❌ **No input validation**
```typescript
// WRONG
const { name } = await req.json();
```

✅ **Correct**
```typescript
const Schema = z.object({ name: z.string().min(1).max(100) });
const parse = Schema.safeParse(await req.json());
if (!parse.success) { /* return error */ }
```

---

❌ **Inconsistent error format**
```typescript
// WRONG
return NextResponse.json({ error: "Something went wrong" });
```

✅ **Correct**
```typescript
return NextResponse.json(
  { ok: false, error: "Something went wrong" },
  { status: 500 }
);
```

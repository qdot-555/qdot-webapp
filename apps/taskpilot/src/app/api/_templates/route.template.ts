/**
 * API Route Template for TaskPilot
 * 
 * This template demonstrates the standard pattern for creating API routes.
 * Copy this file and modify it for your specific endpoint.
 * 
 * CRITICAL PATTERNS (NEVER SKIP):
 * 1. Authentication - Always call getServerUser() first
 * 2. Workspace Context - Get workspace context for multi-tenant operations
 * 3. Input Validation - Use Zod schemas for all external input
 * 4. Workspace Isolation - Always filter queries by workspaceId
 * 5. Error Handling - Use standard { ok, error } response format
 * 
 * @see docs/AI_QUICK_REFERENCE.md for quick patterns
 * @see docs/AI_AGENT_GUIDELINES.md for complete guidelines
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser, getUserContext } from "@/lib/auth";
import { db } from "@/data/store";
import { and, eq } from "drizzle-orm";
import type { ApiResponse } from "@/types";

// ============================================================================
// STEP 1: Define Zod Validation Schemas
// ============================================================================

/**
 * Schema for POST request body
 * 
 * IMPORTANT: Validate ALL external input with Zod
 * - Use descriptive error messages
 * - Set appropriate min/max constraints
 * - Use .uuid() for ID fields
 */
const CreateItemSchema = z.object({
  name: z.string().min(1, "Name is required").max(100, "Name too long"),
  description: z.string().max(500, "Description too long").optional().nullable(),
  // Add more fields as needed
});

/**
 * Schema for PATCH/PUT request body
 */
const UpdateItemSchema = z.object({
  name: z.string().min(1, "Name is required").max(100, "Name too long").optional(),
  description: z.string().max(500, "Description too long").optional().nullable(),
  // Add more fields as needed
});

/**
 * Schema for query parameters (if needed)
 */
const QueryParamsSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  perPage: z.coerce.number().int().positive().max(100).default(50),
});

// ============================================================================
// STEP 2: Define TypeScript Types
// ============================================================================

type CreateItemInput = z.infer<typeof CreateItemSchema>;
type UpdateItemInput = z.infer<typeof UpdateItemSchema>;

// ============================================================================
// GET Handler - List items
// ============================================================================

/**
 * GET /api/your-endpoint
 * 
 * Lists items for the authenticated user's active workspace.
 * 
 * @returns List of items scoped to the user's workspace
 */
export async function GET(req: NextRequest): Promise<NextResponse<ApiResponse>> {
  // STEP 1: Authenticate user
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 }
    );
  }

  // STEP 2: Get workspace context
  const ctx = await getUserContext();
  if (!ctx?.activeWorkspace) {
    return NextResponse.json(
      { ok: false, error: "No active workspace. Please select a workspace." },
      { status: 400 }
    );
  }

  // STEP 3: Validate query parameters (if needed)
  const searchParams = Object.fromEntries(req.nextUrl.searchParams);
  const queryParse = QueryParamsSchema.safeParse(searchParams);
  if (!queryParse.success) {
    return NextResponse.json(
      { ok: false, error: queryParse.error.issues[0]?.message || "Invalid query parameters" },
      { status: 400 }
    );
  }

  // STEP 4: Execute database query with workspace isolation
  try {
    const workspaceId = ctx.activeWorkspace.id;
    
    // CRITICAL: Always include workspaceId filter
    const items = await db
      .select()
      .from(yourTable)  // Replace with your table
      .where(and(
        eq(yourTable.workspaceId, workspaceId),  // ← REQUIRED for data isolation
        // Add other filters here
      ))
      .orderBy(yourTable.createdAt);

    return NextResponse.json({
      ok: true,
      data: items,
      count: items.length,
    });
  } catch (error) {
    console.error("Error fetching items:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to fetch items" },
      { status: 500 }
    );
  }
}

// ============================================================================
// POST Handler - Create item
// ============================================================================

/**
 * POST /api/your-endpoint
 * 
 * Creates a new item in the authenticated user's active workspace.
 * 
 * @param req - Request with JSON body matching CreateItemSchema
 * @returns Created item
 */
export async function POST(req: NextRequest): Promise<NextResponse<ApiResponse>> {
  // STEP 1: Authenticate user
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 }
    );
  }

  // STEP 2: Get workspace context
  const ctx = await getUserContext();
  if (!ctx?.activeWorkspace) {
    return NextResponse.json(
      { ok: false, error: "No active workspace. Please select a workspace." },
      { status: 400 }
    );
  }

  // STEP 3: Parse and validate request body
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON in request body" },
      { status: 400 }
    );
  }

  const parse = CreateItemSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  // STEP 4: Execute database operation with workspace isolation
  try {
    const workspaceId = ctx.activeWorkspace.id;

    // CRITICAL: Always include workspaceId when inserting
    const [created] = await db
      .insert(yourTable)  // Replace with your table
      .values({
        workspaceId,  // ← REQUIRED for data isolation
        ...parse.data,
        // Add other fields as needed
      })
      .returning();

    return NextResponse.json({
      ok: true,
      data: created,
    }, { status: 201 });
  } catch (error) {
    console.error("Error creating item:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to create item" },
      { status: 500 }
    );
  }
}

// ============================================================================
// PATCH Handler - Update item
// ============================================================================

/**
 * PATCH /api/your-endpoint/[id]
 *
 * Updates an existing item. Validates workspace ownership.
 *
 * @param req - Request with JSON body matching UpdateItemSchema
 * @returns Updated item
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse<ApiResponse>> {
  // STEP 1: Authenticate user
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 }
    );
  }

  // STEP 2: Get workspace context
  const ctx = await getUserContext();
  if (!ctx?.activeWorkspace) {
    return NextResponse.json(
      { ok: false, error: "No active workspace. Please select a workspace." },
      { status: 400 }
    );
  }

  // STEP 3: Get and validate route parameters
  const { id } = await params;
  if (!id) {
    return NextResponse.json(
      { ok: false, error: "Item ID is required" },
      { status: 400 }
    );
  }

  // STEP 4: Parse and validate request body
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON in request body" },
      { status: 400 }
    );
  }

  const parse = UpdateItemSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  // STEP 5: Execute database operation with workspace validation
  try {
    const workspaceId = ctx.activeWorkspace.id;

    // CRITICAL: Always validate workspace ownership when updating
    const [updated] = await db
      .update(yourTable)  // Replace with your table
      .set({
        ...parse.data,
        updatedAt: new Date(),
      })
      .where(and(
        eq(yourTable.id, id),
        eq(yourTable.workspaceId, workspaceId)  // ← REQUIRED to prevent cross-workspace updates
      ))
      .returning();

    if (!updated) {
      return NextResponse.json(
        { ok: false, error: "Item not found or access denied" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ok: true,
      data: updated,
    });
  } catch (error) {
    console.error("Error updating item:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to update item" },
      { status: 500 }
    );
  }
}

// ============================================================================
// DELETE Handler - Delete item
// ============================================================================

/**
 * DELETE /api/your-endpoint/[id]
 *
 * Deletes an item. Validates workspace ownership.
 *
 * @returns Success message
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse<ApiResponse>> {
  // STEP 1: Authenticate user
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 }
    );
  }

  // STEP 2: Get workspace context
  const ctx = await getUserContext();
  if (!ctx?.activeWorkspace) {
    return NextResponse.json(
      { ok: false, error: "No active workspace. Please select a workspace." },
      { status: 400 }
    );
  }

  // STEP 3: Get and validate route parameters
  const { id } = await params;
  if (!id) {
    return NextResponse.json(
      { ok: false, error: "Item ID is required" },
      { status: 400 }
    );
  }

  // STEP 4: Execute database operation with workspace validation
  try {
    const workspaceId = ctx.activeWorkspace.id;

    // CRITICAL: Always validate workspace ownership when deleting
    const [deleted] = await db
      .delete(yourTable)  // Replace with your table
      .where(and(
        eq(yourTable.id, id),
        eq(yourTable.workspaceId, workspaceId)  // ← REQUIRED to prevent cross-workspace deletes
      ))
      .returning();

    if (!deleted) {
      return NextResponse.json(
        { ok: false, error: "Item not found or access denied" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ok: true,
      message: "Item deleted successfully",
    });
  } catch (error) {
    console.error("Error deleting item:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to delete item" },
      { status: 500 }
    );
  }
}

// ============================================================================
// NOTES FOR AI AGENTS
// ============================================================================

/**
 * CHECKLIST BEFORE SUBMITTING:
 *
 * ✅ Authentication
 *    - [ ] Called getServerUser() at the start
 *    - [ ] Returned 401 if user is null
 *
 * ✅ Workspace Context
 *    - [ ] Called getUserContext() for workspace-scoped operations
 *    - [ ] Returned 400 if no active workspace
 *
 * ✅ Input Validation
 *    - [ ] Created Zod schema for request body
 *    - [ ] Validated with .safeParse()
 *    - [ ] Returned 400 with helpful error message on validation failure
 *
 * ✅ Workspace Isolation
 *    - [ ] All SELECT queries filter by workspaceId
 *    - [ ] All INSERT operations include workspaceId
 *    - [ ] All UPDATE operations validate workspaceId
 *    - [ ] All DELETE operations validate workspaceId
 *
 * ✅ Error Handling
 *    - [ ] Try-catch blocks around database operations
 *    - [ ] Errors logged with console.error()
 *    - [ ] Consistent { ok: false, error: string } format
 *    - [ ] Appropriate HTTP status codes (400, 401, 403, 404, 500)
 *
 * ✅ Type Safety
 *    - [ ] Explicit return types on all functions
 *    - [ ] No use of 'any' type
 *    - [ ] Imported types from @/types
 *
 * ✅ Testing
 *    - [ ] npm run typecheck passes
 *    - [ ] npm run lint passes
 *    - [ ] npm test passes
 *
 * @see docs/AI_CODE_REVIEW_CHECKLIST.md for complete checklist
 */


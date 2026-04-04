import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser, getUserContext, canWriteInWorkspace } from "@/lib/auth";
import { db } from "@/data/store";
import { boards, columns } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { cloneColumn } from "@/lib/clone";

type RouteContext = { params: Promise<{ boardId: string; columnId: string }> };

const BodySchema = z.object({
  name: z.string().min(1).max(100).optional(),
  includeTasks: z.boolean().optional().default(true),
});

/**
 * POST /api/boards/[boardId]/columns/[columnId]/clone
 * Duplicate column on the same board (workflow edges + tasks optional, default on).
 */
export async function POST(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await getUserContext();
  if (!ctx?.activeWorkspace) {
    return NextResponse.json({ ok: false, error: "No active workspace" }, { status: 400 });
  }

  if (!canWriteInWorkspace(ctx.activeWorkspace.role)) {
    return NextResponse.json({ ok: false, error: "Insufficient permissions" }, { status: 403 });
  }

  const { boardId, columnId } = await context.params;

  const [board] = await db
    .select({ id: boards.id })
    .from(boards)
    .where(and(eq(boards.id, boardId), eq(boards.workspaceId, ctx.activeWorkspace.id)))
    .limit(1);

  if (!board) {
    return NextResponse.json({ ok: false, error: "Board not found" }, { status: 404 });
  }

  const [sourceCol] = await db
    .select({ id: columns.id, name: columns.name })
    .from(columns)
    .where(and(eq(columns.id, columnId), eq(columns.boardId, boardId)))
    .limit(1);

  if (!sourceCol) {
    return NextResponse.json({ ok: false, error: "Column not found" }, { status: 404 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    json = {};
  }

  const parsed = BodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? "Validation failed" },
      { status: 400 }
    );
  }

  const name = parsed.data.name?.trim() || `${sourceCol.name} (Copy)`;
  const includeTasks = parsed.data.includeTasks ?? true;

  try {
    const { newColumnId } = await db.transaction(async (tx) =>
      cloneColumn(tx, {
        boardId,
        sourceColumnId: columnId,
        name,
        includeTasks,
      })
    );

    const [column] = await db
      .select({
        id: columns.id,
        name: columns.name,
        position: columns.position,
        quickAddEnabled: columns.quickAddEnabled,
      })
      .from(columns)
      .where(eq(columns.id, newColumnId))
      .limit(1);

    return NextResponse.json(
      { ok: true, columnId: newColumnId, column: column ?? undefined },
      { status: 201 }
    );
  } catch (e) {
    console.error("clone column:", e);
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : "Failed to clone column" },
      { status: 500 }
    );
  }
}

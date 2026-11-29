import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser, getUserContext, canManageWorkspace } from "@/lib/auth";
import { db } from "@/data/store";
import { boards, columns, tasks } from "@/db/schema";
import { eq, and, asc, inArray } from "drizzle-orm";
import { evaluateColumnDelete, completedAtAfterColumnDelete } from "@/lib/tasks/column-delete-policy";
import { lockBoard } from "@/lib/tasks/move";
import { collaborationBoardWriteRefusal } from "@/lib/boards/board-kind";

type RouteContext = { params: Promise<{ boardId: string; columnId: string }> };

const UpdateColumnSchema = z
  .object({
    name: z.string().min(1, "Column name is required").max(100).optional(),
    quickAddEnabled: z.boolean().optional(),
  })
  .refine((d) => d.name !== undefined || d.quickAddEnabled !== undefined, {
    message: "No updates provided",
  });

async function validateBoardAccess(boardId: string) {
  const user = await getServerUser();
  if (!user) return { error: "Unauthorized" as const, status: 401 };

  const ctx = await getUserContext();
  if (!ctx?.activeWorkspace) return { error: "No active workspace" as const, status: 400 };

  const [board] = await db
    .select({ id: boards.id })
    .from(boards)
    .where(and(eq(boards.id, boardId), eq(boards.workspaceId, ctx.activeWorkspace.id)))
    .limit(1);

  if (!board) return { error: "Board not found" as const, status: 404 };
  return { board, ctx };
}

/**
 * PATCH /api/boards/[boardId]/columns/[columnId]
 * Rename a column
 */
export async function PATCH(req: NextRequest, context: RouteContext) {
  const { boardId, columnId } = await context.params;
  const refused = await collaborationBoardWriteRefusal(boardId);
  if (refused) return refused;
  const result = await validateBoardAccess(boardId);
  if ("error" in result) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = UpdateColumnSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message ?? "Validation failed" },
      { status: 400 }
    );
  }

  if (parse.data.quickAddEnabled !== undefined) {
    const role = result.ctx.activeWorkspace?.role;
    if (!role || !canManageWorkspace(role)) {
      return NextResponse.json(
        { ok: false, error: "Only workspace admins and owners can change quick add settings" },
        { status: 403 }
      );
    }
  }

  try {
    const [existing] = await db
      .select()
      .from(columns)
      .where(and(eq(columns.id, columnId), eq(columns.boardId, boardId)))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ ok: false, error: "Column not found" }, { status: 404 });
    }

    const patch: { name?: string; quickAddEnabled?: boolean } = {};
    if (parse.data.name !== undefined) patch.name = parse.data.name;
    if (parse.data.quickAddEnabled !== undefined) patch.quickAddEnabled = parse.data.quickAddEnabled;

    const [updated] = await db
      .update(columns)
      .set(patch)
      .where(eq(columns.id, columnId))
      .returning({
        id: columns.id,
        name: columns.name,
        position: columns.position,
        quickAddEnabled: columns.quickAddEnabled,
        columnKind: columns.columnKind,
      });

    return NextResponse.json({ ok: true, column: updated });
  } catch (e) {
    console.error("Error updating column:", e);
    return NextResponse.json({ ok: false, error: "Failed to update column" }, { status: 500 });
  }
}

/**
 * DELETE /api/boards/[boardId]/columns/[columnId]
 * Delete a column. Tasks in this column are moved to a remaining column (Done stays Done).
 */
export async function DELETE(_req: NextRequest, context: RouteContext) {
  const { boardId, columnId } = await context.params;
  const refused = await collaborationBoardWriteRefusal(boardId);
  if (refused) return refused;
  const result = await validateBoardAccess(boardId);
  if ("error" in result) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }

  try {
    const allCols = await db
      .select({
        id: columns.id,
        columnKind: columns.columnKind,
        position: columns.position,
      })
      .from(columns)
      .where(eq(columns.boardId, boardId))
      .orderBy(asc(columns.position));

    const decision = evaluateColumnDelete(allCols, columnId);
    if (!decision.ok) {
      return NextResponse.json({ ok: false, error: decision.error }, { status: decision.status });
    }

    const rehomeColumnId = decision.rehomeColumnId;

    await db.transaction(async (tx) => {
      await lockBoard(tx, boardId);
      const moved = await tx
        .select({ id: tasks.id, completedAt: tasks.completedAt })
        .from(tasks)
        .where(eq(tasks.columnId, columnId));
      const now = new Date();
      // Batch task re-homing by resulting completedAt state instead of N sequential UPDATEs under board lock.
      const clearCompletedIds: string[] = [];
      const setNowCompletedIds: string[] = [];
      const keepCompletedIds: string[] = [];

      for (const task of moved) {
        const nextCompletedAt = completedAtAfterColumnDelete({
          taskCompletedAt: task.completedAt,
          fromKind: decision.deletedKind,
          toKind: decision.rehomeKind,
          now,
        });
        if (nextCompletedAt === null) {
          clearCompletedIds.push(task.id);
        } else if (nextCompletedAt === now) {
          setNowCompletedIds.push(task.id);
        } else {
          keepCompletedIds.push(task.id);
        }
      }

      if (clearCompletedIds.length > 0) {
        await tx
          .update(tasks)
          .set({ columnId: rehomeColumnId, completedAt: null, updatedAt: now })
          .where(inArray(tasks.id, clearCompletedIds));
      }
      if (setNowCompletedIds.length > 0) {
        await tx
          .update(tasks)
          .set({ columnId: rehomeColumnId, completedAt: now, updatedAt: now })
          .where(inArray(tasks.id, setNowCompletedIds));
      }
      if (keepCompletedIds.length > 0) {
        await tx
          .update(tasks)
          .set({ columnId: rehomeColumnId, updatedAt: now })
          .where(inArray(tasks.id, keepCompletedIds));
      }
      await tx.delete(columns).where(eq(columns.id, columnId));
    });

    return NextResponse.json({ ok: true, rehomeColumnId });
  } catch (e) {
    console.error("Error deleting column:", e);
    return NextResponse.json({ ok: false, error: "Failed to delete column" }, { status: 500 });
  }
}

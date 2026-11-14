import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser, getUserContext, canManageWorkspace } from "@/lib/auth";
import { db } from "@/data/store";
import { boards } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { handleApiError } from "@/lib/api-error";
import { API_ERRORS } from "@/lib/constants";
import { normalizeTaskAddMode, taskAddModeSchema } from "@/lib/board-task-add-mode";
import { deleteBoardWithDependencies } from "@/lib/boards/delete-board";
import { collaborationBoardDeleteBlock } from "@/lib/tasks/collaboration-delete-guards";

type RouteContext = { params: Promise<{ boardId: string }> };

async function boardInActiveWorkspace(boardId: string) {
  const user = await getServerUser();
  if (!user) return { error: "Unauthorized" as const, status: 401 };

  const ctx = await getUserContext();
  if (!ctx?.activeWorkspace) return { error: "No active workspace" as const, status: 400 };

  const [row] = await db
    .select({
      id: boards.id,
      name: boards.name,
      taskAddMode: boards.taskAddMode,
    })
    .from(boards)
    .where(and(eq(boards.id, boardId), eq(boards.workspaceId, ctx.activeWorkspace.id)))
    .limit(1);

  if (!row) return { error: "Board not found" as const, status: 404 };
  return { ctx, board: row };
}

const PatchBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Board name is required")
      .max(100, "Board name too long")
      .optional(),
    taskAddMode: taskAddModeSchema.optional(),
  })
  .refine((b) => b.name !== undefined || b.taskAddMode !== undefined, {
    message: "No valid fields to update",
  });

/**
 * GET /api/boards/[boardId]
 * Board metadata for the active workspace (e.g. task creation mode).
 */
export async function GET(_req: NextRequest, context: RouteContext) {
  const { boardId } = await context.params;
  const result = await boardInActiveWorkspace(boardId);
  if ("error" in result) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }

  return NextResponse.json({
    ok: true,
    board: {
      id: result.board.id,
      name: result.board.name,
      taskAddMode: normalizeTaskAddMode(result.board.taskAddMode),
    },
  });
}

/**
 * PATCH /api/boards/[boardId]
 * Update board settings (workspace admins/owners only).
 */
export async function PATCH(req: NextRequest, context: RouteContext) {
  const { boardId } = await context.params;
  const result = await boardInActiveWorkspace(boardId);
  if ("error" in result) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }

  const workspace = result.ctx.activeWorkspace;
  if (!workspace || !canManageWorkspace(workspace.role)) {
    return NextResponse.json(
      { ok: false, error: "Only workspace admins and owners can update board settings" },
      { status: 403 }
    );
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = PatchBodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? "Validation failed" },
      { status: 400 }
    );
  }

  try {
    const [updated] = await db
      .update(boards)
      .set({
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.taskAddMode !== undefined
          ? { taskAddMode: parsed.data.taskAddMode }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(boards.id, boardId))
      .returning({
        id: boards.id,
        name: boards.name,
        taskAddMode: boards.taskAddMode,
      });

    return NextResponse.json({
      ok: true,
      board: {
        id: updated.id,
        name: updated.name,
        taskAddMode: normalizeTaskAddMode(updated.taskAddMode),
      },
    });
  } catch (e) {
    return handleApiError(e, API_ERRORS.BOARD_LOAD);
  }
}

/**
 * DELETE /api/boards/[boardId]
 * Permanently delete a board and its columns/tasks (workspace admins/owners only).
 */
export async function DELETE(_req: NextRequest, context: RouteContext) {
  const { boardId } = await context.params;
  const result = await boardInActiveWorkspace(boardId);
  if ("error" in result) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }

  const workspace = result.ctx.activeWorkspace;
  if (!workspace || !canManageWorkspace(workspace.role)) {
    return NextResponse.json(
      { ok: false, error: "Only workspace admins and owners can delete boards" },
      { status: 403 }
    );
  }

  const kept = await collaborationBoardDeleteBlock(db, boardId);
  if (kept) return NextResponse.json({ ok: false, error: kept }, { status: 409 });

  try {
    const deleted = await deleteBoardWithDependencies(boardId, workspace.id);
    return NextResponse.json({
      ok: true,
      deletedBoardId: deleted.deletedBoardId,
      redirectBoardId: deleted.redirectBoardId,
    });
  } catch (e) {
    return handleApiError(e, API_ERRORS.BOARD_DELETE);
  }
}

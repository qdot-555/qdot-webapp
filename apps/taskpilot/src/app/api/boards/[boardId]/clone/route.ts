import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser, getUserContext, canWriteInWorkspace } from "@/lib/auth";
import { db } from "@/data/store";
import { boards } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { handleApiError } from "@/lib/api-error";
import { API_ERRORS } from "@/lib/constants";
import { cloneBoard } from "@/lib/clone";

type RouteContext = { params: Promise<{ boardId: string }> };

const BodySchema = z.object({
  name: z.string().min(1).max(100).optional(),
  includeTasks: z.boolean().optional().default(true),
});

/**
 * POST /api/boards/[boardId]/clone
 * Duplicate board in the active workspace (columns, workflow, labels; tasks optional, default on).
 * Cloned tasks start fresh: no conversation, activity/history rows, or worklogs are copied.
 */
export async function POST(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await getUserContext();
  const activeWorkspace = ctx?.activeWorkspace;
  if (!activeWorkspace) {
    return NextResponse.json(
      { ok: false, error: "No active workspace. Please select a workspace." },
      { status: 400 }
    );
  }

  if (!canWriteInWorkspace(activeWorkspace.role)) {
    return NextResponse.json({ ok: false, error: "Insufficient permissions" }, { status: 403 });
  }

  const { boardId } = await context.params;

  const [source] = await db
    .select({
      id: boards.id,
      name: boards.name,
      orgId: boards.orgId,
      workspaceId: boards.workspaceId,
    })
    .from(boards)
    .where(and(eq(boards.id, boardId), eq(boards.workspaceId, activeWorkspace.id)))
    .limit(1);

  if (!source) {
    return NextResponse.json({ ok: false, error: "Board not found" }, { status: 404 });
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

  const name = parsed.data.name?.trim() || `${source.name} (Copy)`;
  const includeTasks = parsed.data.includeTasks;

  try {
    const { newBoardId } = await db.transaction(async (tx) =>
      cloneBoard(tx, {
        sourceBoardId: boardId,
        workspaceId: activeWorkspace.id,
        orgId: source.orgId ?? activeWorkspace.orgId ?? null,
        name,
        includeTasks,
      })
    );

    return NextResponse.json({ ok: true, boardId: newBoardId }, { status: 201 });
  } catch (e) {
    console.error("clone board:", e);
    return handleApiError(e, API_ERRORS.BOARD_CREATE);
  }
}

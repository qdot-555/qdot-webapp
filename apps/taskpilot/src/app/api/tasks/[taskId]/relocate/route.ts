import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/data/store";
import { boards, tasks } from "@/db/schema";
import { canWriteInWorkspace, getServerUser, validateWorkspaceAccess } from "@/lib/auth";
import { RelocateBodySchema, RELOCATE_ERRORS } from "@/lib/tasks/relocate-policy";
import { relocateTaskToBoard } from "@/lib/tasks/relocate";
import { formatDbError } from "@/lib/tasks/move";
import { getTaskAccessContext } from "@/lib/worklog/server";

type RouteContext = { params: Promise<{ taskId: string }> };

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: RELOCATE_ERRORS.unauthorized.error }, { status: 401 });
    }

    const { taskId } = await context.params;
    let json: unknown;
    try {
      json = await req.json();
    } catch {
      return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
    }

    const parsed = RelocateBodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message ?? "Validation failed" },
        { status: 400 }
      );
    }

    const access = await getTaskAccessContext(taskId, user.id);
    if (!access) {
      return NextResponse.json({ ok: false, ...RELOCATE_ERRORS.notFound });
    }

    const [current] = await db
      .select({ boardId: tasks.boardId, workspaceId: tasks.workspaceId, parentTaskId: tasks.parentTaskId })
      .from(tasks)
      .where(eq(tasks.id, taskId))
      .limit(1);
    if (!current) {
      return NextResponse.json({ ok: false, ...RELOCATE_ERRORS.notFound });
    }

    const [targetBoard] = await db
      .select({ id: boards.id, workspaceId: boards.workspaceId, kind: boards.kind })
      .from(boards)
      .where(eq(boards.id, parsed.data.targetBoardId))
      .limit(1);

    // A collaboration task lives on its own collaboration board, shared with the partner (0077):
    // it never moves off it, and nothing else moves onto one. Its original can move freely.
    if (current.parentTaskId) {
      return NextResponse.json(
        { ok: false, error: "A collaboration stays on its collaboration board. Move its original task instead." },
        { status: 409 }
      );
    }
    if (targetBoard?.kind === "collaboration") {
      return NextResponse.json({ ok: false, error: "Tasks cannot be moved onto a collaboration board." }, { status: 409 });
    }

    const sourceWorkspaceId =
      access.workspace?.workspaceId ?? current.workspaceId ?? null;
    const canWriteSource = canWriteInWorkspace(access.workspace?.role ?? "viewer");

    let canWriteTarget = false;
    if (targetBoard?.workspaceId) {
      const targetWs = await validateWorkspaceAccess(user.id, targetBoard.workspaceId);
      canWriteTarget = Boolean(targetWs && canWriteInWorkspace(targetWs.role));
    }

    const result = await relocateTaskToBoard({
      taskId,
      sourceBoardId: current.boardId,
      sourceWorkspaceId,
      canWriteSource,
      targetBoardId: parsed.data.targetBoardId,
      toColumnId: parsed.data.toColumnId,
      canWriteTarget,
      targetExists: Boolean(targetBoard),
      targetWorkspaceId: targetBoard?.workspaceId ?? null,
    });

    if (!result.ok) {
      return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
    }

    return NextResponse.json({
      ok: true,
      boardId: result.boardId,
      columnId: result.columnId,
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: formatDbError(e) }, { status: 400 });
  }
}

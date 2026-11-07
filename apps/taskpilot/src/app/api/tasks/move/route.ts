import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { columns, tasks } from "@/db/schema";
import { eq, inArray } from "drizzle-orm";
import { canWriteInWorkspace, getServerUser } from "@/lib/auth";
import { isCollaboratorRole } from "@/lib/auth/roles";
import { isTransitionAllowed } from "@/lib/workflow";
import { formatDbError, moveTaskToColumn, TaskAccessChangedError } from "@/lib/tasks/move";
import { getTaskAccessContext } from "@/lib/worklog/server";
import { editableTaskFields, getTaskRelationshipContext } from "@/lib/tasks/task-access";
import { recordCollaborationColumnChange } from "@/lib/tasks/collaboration-history";
import { logAuditEvent } from "@/lib/audit/log";

const Body = z.object({
  boardId: z.string().uuid(),
  taskId: z.string().uuid(),
  toColumnId: z.string().uuid(),
  newIndex: z.number().int().nonnegative(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const json = await req.json();
    const { boardId, taskId, toColumnId, newIndex } = Body.parse(json);

    const access = await getTaskAccessContext(taskId, user.id);
    if (!access) {
      return NextResponse.json({ ok: false, error: "Task not found" }, { status: 404 });
    }
    const role = access.workspace?.role ?? "viewer";
    if (!canWriteInWorkspace(role) && !isCollaboratorRole(role)) {
      return NextResponse.json({ ok: false, error: "Insufficient permissions" }, { status: 403 });
    }
    // Moving changes the shared status: the caller must be allowed to change it (S4 field policy).
    let authorize: ((tx: Parameters<typeof getTaskRelationshipContext>[0]) => Promise<boolean>) | undefined;
    if (access.task.orgId) {
      const relCtx = await getTaskRelationshipContext(db, taskId, user.id);
      if (!editableTaskFields(relCtx).has("columnId")) {
        return NextResponse.json({ ok: false, error: "Insufficient permissions" }, { status: 403 });
      }
      // Same check again inside the move, under the task's delegation lock.
      authorize = async (tx) => {
        const locked = await getTaskRelationshipContext(tx, taskId, user.id);
        return editableTaskFields(locked).has("columnId") && locked?.delegationId === relCtx?.delegationId;
      };
    }

    const current = await db
      .select({ columnId: tasks.columnId })
      .from(tasks)
      .where(eq(tasks.id, taskId))
      .limit(1);
    if (current.length === 0) {
      return NextResponse.json({ ok: false, error: "Task not found" }, { status: 404 });
    }
    const fromColumnId = current[0].columnId as string;

    const allowed = await isTransitionAllowed(boardId, fromColumnId, toColumnId);
    if (!allowed) {
      return NextResponse.json(
        {
          ok: false,
          error: "Workflow does not allow moving tasks from this column to the target column",
        },
        { status: 400 }
      );
    }

    await moveTaskToColumn({ boardId, taskId, toColumnId, newIndex, authorize });
    await recordCollaborationColumnChange(db, { taskId, actorUserId: user.id, fromColumnId, toColumnId });

    logAuditEvent({
      orgId: access.task.orgId ?? null,
      workspaceId: access.task.workspaceId ?? null,
      actorUserId: user.id,
      action: "task.moved",
      entityType: "task",
      entityId: taskId,
      meta: { boardId, fromColumnId, toColumnId, newIndex },
    }).catch(() => {});

    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof TaskAccessChangedError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: 409 });
    }
    return NextResponse.json({ ok: false, error: formatDbError(e) }, { status: 400 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { getServerUser } from "@/lib/auth";
import { acceptTaskDelegation } from "@/lib/tasks/delegation-service";
import {
  acceptCollaboration,
  collaborationErrorStatus,
  isCollaborationDelegation,
} from "@/lib/tasks/collaboration-service";

const RouteParamsSchema = z.object({
  taskId: z.string().uuid(),
  delegationId: z.string().uuid(),
});

import { createNotifications } from "@/lib/notifications/create";
import { organizations, tasks } from "@/db/schema";
import { eq } from "drizzle-orm";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ taskId: string; delegationId: string }> }
) {
  try {
    const { taskId, delegationId } = RouteParamsSchema.parse(await context.params);
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, code: "UNAUTHORIZED", error: "Unauthorized" }, { status: 401 });
    }

    // A collaboration records who accepted in its history; the rules are the same.
    const isCollaboration = await isCollaborationDelegation(db, delegationId, taskId);
    const result = isCollaboration
      ? await acceptCollaboration(db, { delegationId, actorUserId: user.id })
      : await acceptTaskDelegation(db, { taskId, delegationId, actorUserId: user.id });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, code: result.code, error: result.error },
        { status: collaborationErrorStatus(result.code) }
      );
    }

    // In-App Notification to delegator
    try {
      if (result.data.delegatedByUserId) {
        const [targetOrg] = await db
          .select({ name: organizations.name })
          .from(organizations)
          .where(eq(organizations.id, result.data.delegatedToOrgId))
          .limit(1);
        const targetOrgName = targetOrg?.name ?? "Partner";

        const [task] = await db
          .select({ title: tasks.title, boardId: tasks.boardId, parentTaskId: tasks.parentTaskId })
          .from(tasks)
          .where(eq(tasks.id, taskId))
          .limit(1);
        const collaboration = Boolean(task?.parentTaskId);

        await createNotifications([
          {
            recipientUserId: result.data.delegatedByUserId,
            type: "task_delegation_accepted",
            title: collaboration ? `${targetOrgName} accepted your invitation` : `Delegation Accepted by ${targetOrgName}`,
            body: collaboration
              ? `You're now working with ${targetOrgName} on "${task?.title || "a task"}".`
              : `${targetOrgName} accepted the delegation for "${task?.title || "a task"}".`,
            entityType: "task",
            entityId: taskId,
            recipientKind: "member",
            meta: {
              taskId,
              delegationId,
              delegatedToOrgId: result.data.delegatedToOrgId,
              // The link is chosen for the recipient (its board, or its projection if it is itself a collaborator).
              boardId: task?.boardId,
            },
          },
        ]);
      }
    } catch (notifErr) {
      console.warn("[Delegations accept POST] Notification error:", notifErr);
    }

    return NextResponse.json({ ok: true, delegation: result.data });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ ok: false, code: "INVALID_REQUEST", error: err.issues[0]?.message || "Invalid request" }, { status: 400 });
    }
    console.error("POST /api/tasks/[taskId]/delegations/[delegationId]/accept error:", err);
    return NextResponse.json({ ok: false, code: "INTERNAL_ERROR", error: "Internal server error" }, { status: 500 });
  }
}

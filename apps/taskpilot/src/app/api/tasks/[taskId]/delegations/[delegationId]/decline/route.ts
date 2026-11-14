import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { getServerUser } from "@/lib/auth";
import {
  declineTaskDelegation,
  mapErrorCodeToStatus,
} from "@/lib/tasks/delegation-service";
import {
  collaborationErrorStatus,
  declineCollaboration,
  isCollaborationDelegation,
} from "@/lib/tasks/collaboration-service";
import { notifyCollaborationEnded } from "@/lib/tasks/collaboration-notify";

const RouteParamsSchema = z.object({
  taskId: z.string().uuid(),
  delegationId: z.string().uuid(),
});

import { createNotifications } from "@/lib/notifications/create";
import { organizations, tasks } from "@/db/schema";
import { eq } from "drizzle-orm";

// A collaboration is declined with a reason both organizations see.
const DeclineBodySchema = z.object({ reason: z.string().max(2000).optional().nullable() });

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ taskId: string; delegationId: string }> }
) {
  try {
    const { taskId, delegationId } = RouteParamsSchema.parse(await context.params);
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, code: "UNAUTHORIZED", error: "Unauthorized" }, { status: 401 });
    }

    const body = DeclineBodySchema.parse((await req.json().catch(() => null)) ?? {});

    if (await isCollaborationDelegation(db, delegationId, taskId)) {
      const declined = await declineCollaboration(db, { delegationId, actorUserId: user.id, reason: body.reason ?? "" });
      if (!declined.ok) {
        return NextResponse.json(
          { ok: false, code: declined.code, error: declined.error },
          { status: collaborationErrorStatus(declined.code) }
        );
      }
      await notifyCollaborationEnded(db, {
        subtaskId: taskId,
        delegation: declined.data,
        endedByOrgId: declined.data.delegatedToOrgId,
        reason: (body.reason ?? "").trim(),
        kind: "declined",
      });
      return NextResponse.json({ ok: true, delegation: declined.data });
    }

    const result = await declineTaskDelegation(db, {
      taskId,
      delegationId,
      actorUserId: user.id,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, code: result.code, error: result.error },
        { status: mapErrorCodeToStatus(result.code) }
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
          .select({ title: tasks.title })
          .from(tasks)
          .where(eq(tasks.id, taskId))
          .limit(1);

        await createNotifications([
          {
            recipientUserId: result.data.delegatedByUserId,
            type: "task_delegation_declined",
            title: `Delegation Declined by ${targetOrgName}`,
            body: `${targetOrgName} declined the delegation for "${task?.title || "a task"}".`,
            entityType: "task",
            entityId: taskId,
            recipientKind: "member",
            meta: {
              taskId,
              delegationId,
              delegatedToOrgId: result.data.delegatedToOrgId,
            },
          },
        ]);
      }
    } catch (notifErr) {
      console.warn("[Delegations decline POST] Notification error:", notifErr);
    }

    return NextResponse.json({ ok: true, delegation: result.data });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ ok: false, code: "INVALID_REQUEST", error: err.issues[0]?.message || "Invalid request" }, { status: 400 });
    }
    console.error("POST /api/tasks/[taskId]/delegations/[delegationId]/decline error:", err);
    return NextResponse.json({ ok: false, code: "INTERNAL_ERROR", error: "Internal server error" }, { status: 500 });
  }
}

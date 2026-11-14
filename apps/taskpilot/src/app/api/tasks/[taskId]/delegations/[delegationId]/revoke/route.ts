import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { getServerUser } from "@/lib/auth";
import {
  revokeTaskDelegation,
  mapErrorCodeToStatus,
} from "@/lib/tasks/delegation-service";
import {
  collaborationErrorStatus,
  isCollaborationDelegation,
  stopCollaboration,
} from "@/lib/tasks/collaboration-service";
import { notifyCollaborationEnded } from "@/lib/tasks/collaboration-notify";
import { and, eq } from "drizzle-orm";
import { taskDelegationEvents } from "@/db/schema";

/** Whether the partner ever saw this collaboration (it left on hold at some point). */
async function wasShownToPartner(delegationId: string): Promise<boolean> {
  const [shown] = await db
    .select({ id: taskDelegationEvents.id })
    .from(taskDelegationEvents)
    .where(and(eq(taskDelegationEvents.delegationId, delegationId), eq(taskDelegationEvents.toStatus, "pending")))
    .limit(1);
  return Boolean(shown);
}

const RouteParamsSchema = z.object({
  taskId: z.string().uuid(),
  delegationId: z.string().uuid(),
});

// A collaboration is stopped (or withdrawn) with a reason both organizations see.
const RevokeBodySchema = z.object({ reason: z.string().max(2000).optional().nullable() });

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

    const body = RevokeBodySchema.parse((await req.json().catch(() => null)) ?? {});

    if (await isCollaborationDelegation(db, delegationId, taskId)) {
      const stopped = await stopCollaboration(db, { delegationId, actorUserId: user.id, reason: body.reason ?? "" });
      if (!stopped.ok) {
        return NextResponse.json(
          { ok: false, code: stopped.code, error: stopped.error },
          { status: collaborationErrorStatus(stopped.code) }
        );
      }
      // An on-hold collaboration was never shown to the partner: nothing to tell it.
      if (stopped.data.endedByOrgId && (await wasShownToPartner(delegationId))) {
        await notifyCollaborationEnded(db, {
          subtaskId: taskId,
          delegation: stopped.data,
          endedByOrgId: stopped.data.endedByOrgId,
          reason: stopped.data.endedReason ?? "",
          kind: "stopped",
        });
      }
      return NextResponse.json({ ok: true, delegation: stopped.data });
    }

    const result = await revokeTaskDelegation(db, {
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

    return NextResponse.json({ ok: true, ...result.data });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ ok: false, code: "INVALID_REQUEST", error: err.issues[0]?.message || "Invalid request" }, { status: 400 });
    }
    console.error("POST /api/tasks/[taskId]/delegations/[delegationId]/revoke error:", err);
    return NextResponse.json({ ok: false, code: "INTERNAL_ERROR", error: "Internal server error" }, { status: 500 });
  }
}

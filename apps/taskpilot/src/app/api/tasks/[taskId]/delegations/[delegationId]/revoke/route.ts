import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { getServerUser } from "@/lib/auth";
import {
  revokeTaskDelegation,
  mapErrorCodeToStatus,
} from "@/lib/tasks/delegation-service";

const RouteParamsSchema = z.object({
  taskId: z.string().uuid(),
  delegationId: z.string().uuid(),
});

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

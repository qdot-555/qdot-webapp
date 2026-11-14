import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { getServerUser } from "@/lib/auth";
import { collaborationErrorStatus } from "@/lib/tasks/collaboration-service";
import { listCollaborationHistory } from "@/lib/tasks/collaboration-history";

const ParamsSchema = z.object({ taskId: z.string().uuid() });

/**
 * GET /api/tasks/[taskId]/collaboration-history
 * The history of the collaboration on this (collaboration) task, for either of its two
 * organizations.
 */
export async function GET(_req: NextRequest, context: { params: Promise<{ taskId: string }> }) {
  try {
    const { taskId } = ParamsSchema.parse(await context.params);
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    const r = await listCollaborationHistory(db, { subtaskId: taskId, actorUserId: user.id });
    if (!r.ok) return NextResponse.json({ ok: false, code: r.code, error: r.error }, { status: collaborationErrorStatus(r.code) });
    return NextResponse.json({ ok: true, history: r.data });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ ok: false, error: err.issues[0]?.message || "Invalid request" }, { status: 400 });
    }
    console.error("GET /api/tasks/[taskId]/collaboration-history error:", err);
    return NextResponse.json({ ok: false, error: "Internal server error" }, { status: 500 });
  }
}

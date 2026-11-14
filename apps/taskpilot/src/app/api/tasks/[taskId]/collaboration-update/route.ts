import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { getUserContext } from "@/lib/auth";
import { collaborationErrorStatus } from "@/lib/tasks/collaboration-service";
import { dismissUpdate, getPendingUpdate, shareUpdate } from "@/lib/tasks/collaboration-updates";

const ParamsSchema = z.object({ taskId: z.string().uuid() });
const ActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("share"), delegationIds: z.array(z.string().uuid()).min(1).max(30) }),
  z.object({ action: z.literal("dismiss") }),
]);
type Ctx = { params: Promise<{ taskId: string }> };

/** GET: the update waiting on this task for the caller's organization (null when none). */
export async function GET(_req: NextRequest, context: Ctx) {
  try {
    const { taskId } = ParamsSchema.parse(await context.params);
    const ctx = await getUserContext();
    if (!ctx) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    const update = await getPendingUpdate(db, { taskId, userId: ctx.id, activeOrgId: ctx.activeWorkspace?.orgId ?? null });
    return NextResponse.json({ ok: true, update });
  } catch (err) {
    if (err instanceof z.ZodError) return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
    console.error("GET /api/tasks/[taskId]/collaboration-update error:", err);
    return NextResponse.json({ ok: false, error: "Internal server error" }, { status: 500 });
  }
}

/** POST: share the waiting update with chosen collaborators, or dismiss it. */
export async function POST(req: NextRequest, context: Ctx) {
  try {
    const { taskId } = ParamsSchema.parse(await context.params);
    const ctx = await getUserContext();
    if (!ctx) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    const body = ActionSchema.parse(await req.json());
    const params = { taskId, userId: ctx.id, activeOrgId: ctx.activeWorkspace?.orgId ?? null };
    const r = body.action === "share" ? await shareUpdate(db, { ...params, delegationIds: body.delegationIds }) : await dismissUpdate(db, params);
    if (!r.ok) return NextResponse.json({ ok: false, code: r.code, error: r.error }, { status: collaborationErrorStatus(r.code) });
    return NextResponse.json({ ok: true, ...(r.data ?? {}) });
  } catch (err) {
    if (err instanceof z.ZodError) return NextResponse.json({ ok: false, error: err.issues[0]?.message || "Invalid request" }, { status: 400 });
    console.error("POST /api/tasks/[taskId]/collaboration-update error:", err);
    return NextResponse.json({ ok: false, error: "Internal server error" }, { status: 500 });
  }
}

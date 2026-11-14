import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { getServerUser } from "@/lib/auth";
import { collaborationErrorStatus } from "@/lib/tasks/collaboration-service";
import { removeCollaborationColumn, renameCollaborationColumn } from "@/lib/tasks/collaboration-columns";

const ParamsSchema = z.object({ boardId: z.string().uuid(), columnId: z.string().uuid() });
const RenameSchema = z.object({ name: z.string().min(1).max(80) });

type Ctx = { params: Promise<{ boardId: string; columnId: string }> };

/** PATCH: renames a column (only the organization that added it). */
export async function PATCH(req: NextRequest, context: Ctx) {
  try {
    const { boardId, columnId } = ParamsSchema.parse(await context.params);
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    const body = RenameSchema.parse(await req.json());
    const r = await renameCollaborationColumn(db, { boardId, columnId, actorUserId: user.id, name: body.name });
    if (!r.ok) return NextResponse.json({ ok: false, code: r.code, error: r.error }, { status: collaborationErrorStatus(r.code) });
    return NextResponse.json({ ok: true, column: r.data });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ ok: false, error: err.issues[0]?.message || "Invalid request" }, { status: 400 });
    }
    console.error("PATCH /api/collaborations/board/[boardId]/columns/[columnId] error:", err);
    return NextResponse.json({ ok: false, error: "Internal server error" }, { status: 500 });
  }
}

/** DELETE: removes a column (only the organization that added it; not while the task is in it). */
export async function DELETE(_req: NextRequest, context: Ctx) {
  try {
    const { boardId, columnId } = ParamsSchema.parse(await context.params);
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    const r = await removeCollaborationColumn(db, { boardId, columnId, actorUserId: user.id });
    if (!r.ok) return NextResponse.json({ ok: false, code: r.code, error: r.error }, { status: collaborationErrorStatus(r.code) });
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ ok: false, error: err.issues[0]?.message || "Invalid request" }, { status: 400 });
    }
    console.error("DELETE /api/collaborations/board/[boardId]/columns/[columnId] error:", err);
    return NextResponse.json({ ok: false, error: "Internal server error" }, { status: 500 });
  }
}

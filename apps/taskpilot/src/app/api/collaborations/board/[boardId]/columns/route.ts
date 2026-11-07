import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { getServerUser } from "@/lib/auth";
import { collaborationErrorStatus, type CollaborationResult } from "@/lib/tasks/collaboration-service";
import {
  addCollaborationColumn,
  listCollaborationColumns,
  reorderCollaborationColumns,
} from "@/lib/tasks/collaboration-columns";

const ParamsSchema = z.object({ boardId: z.string().uuid() });
const AddSchema = z.object({
  name: z.string().min(1).max(80),
  columnKind: z.enum(["backlog", "active", "done"]).default("active"),
});
const ReorderSchema = z.object({ columnIds: z.array(z.string().uuid()).min(1).max(30) });

type Ctx = { params: Promise<{ boardId: string }> };

function reply<T>(r: CollaborationResult<T>, ok: (data: T) => Record<string, unknown>, status = 200) {
  if (!r.ok) return NextResponse.json({ ok: false, code: r.code, error: r.error }, { status: collaborationErrorStatus(r.code) });
  return NextResponse.json({ ok: true, ...ok(r.data) }, { status });
}

async function handle(fn: (boardId: string, userId: string) => Promise<NextResponse>, context: Ctx, label: string) {
  try {
    const { boardId } = ParamsSchema.parse(await context.params);
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    return await fn(boardId, user.id);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ ok: false, error: err.issues[0]?.message || "Invalid request" }, { status: 400 });
    }
    console.error(`${label} /api/collaborations/board/[boardId]/columns error:`, err);
    return NextResponse.json({ ok: false, error: "Internal server error" }, { status: 500 });
  }
}

/** GET: the collaboration's columns, in order, with which ones the caller's organization added. */
export async function GET(_req: NextRequest, context: Ctx) {
  return handle(async (boardId, userId) => reply(await listCollaborationColumns(db, { boardId, actorUserId: userId }), (columns) => ({ columns })), context, "GET");
}

/** POST: adds a column (either organization in the collaboration). */
export async function POST(req: NextRequest, context: Ctx) {
  return handle(
    async (boardId, userId) => {
      const body = AddSchema.parse(await req.json());
      return reply(
        await addCollaborationColumn(db, { boardId, actorUserId: userId, name: body.name, columnKind: body.columnKind }),
        (column) => ({ column }),
        201
      );
    },
    context,
    "POST"
  );
}

/** PUT: a new order for every column (either organization). */
export async function PUT(req: NextRequest, context: Ctx) {
  return handle(
    async (boardId, userId) => {
      const body = ReorderSchema.parse(await req.json());
      return reply(await reorderCollaborationColumns(db, { boardId, actorUserId: userId, columnIds: body.columnIds }), (d) => d);
    },
    context,
    "PUT"
  );
}

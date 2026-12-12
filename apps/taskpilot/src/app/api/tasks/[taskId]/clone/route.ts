import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { tasks } from "@/db/schema";
import { eq } from "drizzle-orm";
import { canWriteInWorkspace, getServerUser } from "@/lib/auth";
import { db } from "@/data/store";
import { cloneTask, CLONE_TASK_NO_TODO_COLUMN } from "@/lib/clone";
import { getTaskAccessContext } from "@/lib/worklog/server";

type RouteContext = { params: Promise<{ taskId: string }> };

const BodySchema = z.object({
  title: z.string().min(1).max(200).optional(),
});

/**
 * POST /api/tasks/[taskId]/clone
 * Duplicate task on the same board into To Do. Copies content (description, labels, assignees,
 * customers, estimate) but starts fresh: no conversation, activity/history rows, or worklogs.
 * Client-supplied column ids are ignored.
 */
export async function POST(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { taskId } = await context.params;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    json = {};
  }

  const parsed = BodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? "Validation failed" },
      { status: 400 }
    );
  }

  const access = await getTaskAccessContext(taskId, user.id);
  if (!access) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }
  if (!canWriteInWorkspace(access.workspace?.role ?? "viewer")) {
    return NextResponse.json({ ok: false, error: "Insufficient permissions" }, { status: 403 });
  }

  const [current] = await db
    .select({
      title: tasks.title,
    })
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);

  if (!current) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }

  const title = parsed.data.title?.trim() || `${current.title} (Copy)`;

  try {
    const { newTaskId } = await db.transaction(async (tx) =>
      cloneTask(tx, {
        sourceTaskId: taskId,
        title,
      })
    );

    return NextResponse.json({ ok: true, taskId: newTaskId }, { status: 201 });
  } catch (e) {
    console.error("clone task:", e);
    if (e instanceof Error && e.message === CLONE_TASK_NO_TODO_COLUMN) {
      return NextResponse.json(
        { ok: false, error: CLONE_TASK_NO_TODO_COLUMN },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { ok: false, error: "Failed to clone task" },
      { status: 500 }
    );
  }
}

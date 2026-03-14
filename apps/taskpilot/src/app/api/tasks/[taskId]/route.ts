import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { tasks } from "@/db/schema";
import { asc, count, eq } from "drizzle-orm";
import { isTransitionAllowed } from "@/lib/workflow";
import { getServerUser } from "@/lib/auth";
import { recordDelegation } from "@/lib/delegation";

const prioritySchema = z.enum(["low", "medium", "high", "urgent"]);

const IdParams = z.object({ taskId: z.string().uuid() });
const UpdateBody = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().max(4000).nullable().optional(),
  columnId: z.string().uuid().optional(),
  boardId: z.string().uuid().optional(),
  priority: prioritySchema.optional(),
  assigneeUserId: z.string().uuid().nullable().optional(),
  customerId: z.string().uuid().nullable().optional(),
  dueDate: z.string().nullable().optional(),
});

export async function PATCH(req: NextRequest, context: { params: Promise<{ taskId: string }> }) {
  try {
    const { taskId } = IdParams.parse(await context.params);
    const json = await req.json();
    const parsed = UpdateBody.parse(json);
    const {
      title,
      description,
      columnId,
      priority,
      assigneeUserId,
      customerId,
      dueDate,
    } = parsed;

    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    // Fetch current row for boardId/column logic and assignee tracking
    const current = await db
      .select({ boardId: tasks.boardId, columnId: tasks.columnId, assigneeUserId: tasks.assigneeUserId })
      .from(tasks)
      .where(eq(tasks.id, taskId))
      .limit(1);
    if (current.length === 0) return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });

    const boardId = current[0].boardId as string;
    const fromColumnId = current[0].columnId as string;
    const toColumnId = columnId ?? fromColumnId;

    if (toColumnId !== fromColumnId) {
      const allowed = await isTransitionAllowed(boardId, fromColumnId, toColumnId);
      if (!allowed) {
        return NextResponse.json(
          { ok: false, error: "Workflow does not allow moving tasks from this column to the target column" },
          { status: 400 }
        );
      }
    }

    // Build update object - only include changed fields
    const updateData: {
      columnId: string;
      updatedAt: Date;
      title?: string;
      description?: string | null;
      priority?: "low" | "medium" | "high" | "urgent";
      assigneeUserId?: string | null;
      customerId?: string | null;
      dueDate?: Date | null;
    } = {
      columnId: toColumnId,
      updatedAt: new Date(),
    };
    if (title !== undefined) updateData.title = title;
    if (description !== undefined) updateData.description = description ?? null;
    if (priority !== undefined) updateData.priority = priority;
    if (assigneeUserId !== undefined) updateData.assigneeUserId = assigneeUserId ?? null;
    if (customerId !== undefined) updateData.customerId = customerId ?? null;
    if (dueDate !== undefined) updateData.dueDate = dueDate ? new Date(dueDate) : null;

    // Update basics
    await db.update(tasks).set(updateData).where(eq(tasks.id, taskId));

    // Record delegation history if assignee changed
    if (assigneeUserId !== undefined) {
      const oldAssignee = (current[0].assigneeUserId as string | null) ?? null;
      const newAssignee = assigneeUserId ?? null;
      if (oldAssignee !== newAssignee) {
        recordDelegation(taskId, oldAssignee, newAssignee, user.id).catch((err) =>
          console.error("[Tasks] Failed to record delegation history:", err)
        );
      }
    }

    // If moved, place at end of dest column
    if (toColumnId !== fromColumnId) {
      const [{ c }] = await db
        .select({ c: count() })
        .from(tasks)
        .where(eq(tasks.columnId, toColumnId));
      await db.update(tasks).set({ position: Number(c) }).where(eq(tasks.id, taskId));

      // Reindex from column to compact
      const src = await db
        .select({ id: tasks.id })
        .from(tasks)
        .where(eq(tasks.columnId, fromColumnId))
        .orderBy(asc(tasks.position));
      for (let i = 0; i < src.length; i++) {
        await db.update(tasks).set({ position: i }).where(eq(tasks.id, src[i].id));
      }
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
  }
}

export async function DELETE(_req: NextRequest, context: { params: Promise<{ taskId: string }> }) {
  try {
    const { taskId } = IdParams.parse(await context.params);

    // Get column for reindexing after delete
    const current = await db
      .select({ columnId: tasks.columnId })
      .from(tasks)
      .where(eq(tasks.id, taskId))
      .limit(1);
    if (current.length === 0) return NextResponse.json({ ok: true });
    const fromColumnId = current[0].columnId as string;

    await db.delete(tasks).where(eq(tasks.id, taskId));

    // Reindex the column
    const rows = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(eq(tasks.columnId, fromColumnId))
      .orderBy(asc(tasks.position));
    for (let i = 0; i < rows.length; i++) {
      await db.update(tasks).set({ position: i }).where(eq(tasks.id, rows[i].id));
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
  }
}


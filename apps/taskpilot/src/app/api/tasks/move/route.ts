import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { tasks } from "@/db/schema";
import { asc, eq } from "drizzle-orm";

const Body = z.object({
  boardId: z.string().uuid(),
  taskId: z.string().uuid(),
  toColumnId: z.string().uuid(),
  newIndex: z.number().int().nonnegative(),
});

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const { boardId, taskId, toColumnId, newIndex } = Body.parse(json);

    await db.transaction(async (tx) => {
      // Determine fromColumnId
      const current = await tx
        .select({ columnId: tasks.columnId })
        .from(tasks)
        .where(eq(tasks.id, taskId))
        .limit(1);
      if (current.length === 0) return;
      const fromColumnId = current[0].columnId as string;

      // Move task to new column (position will be normalized below)
      await tx.update(tasks).set({ columnId: toColumnId }).where(eq(tasks.id, taskId));

      // Reindex source column (remove the moved task and compact positions)
      const src = await tx
        .select({ id: tasks.id })
        .from(tasks)
        .where(eq(tasks.columnId, fromColumnId))
        .orderBy(asc(tasks.position));
      for (let i = 0; i < src.length; i++) {
        await tx.update(tasks).set({ position: i }).where(eq(tasks.id, src[i].id));
      }

      // Reindex dest column (insert moved task at newIndex and compact positions)
      const dest = await tx
        .select({ id: tasks.id })
        .from(tasks)
        .where(eq(tasks.columnId, toColumnId))
        .orderBy(asc(tasks.position));

      // splice taskId at newIndex into dest ids
      const ids = dest.map((d) => d.id);
      const insertAt = Math.min(Math.max(newIndex, 0), ids.length);
      ids.splice(insertAt, 0, taskId);

      for (let i = 0; i < ids.length; i++) {
        await tx.update(tasks).set({ position: i }).where(eq(tasks.id, ids[i]!));
      }
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
  }
}


import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { tasks } from "@/db/schema";
import { and, asc, count, eq } from "drizzle-orm";

const CreateBody = z.object({
  boardId: z.string().uuid(),
  orgId: z.string().uuid().optional(),
  workspaceId: z.string().uuid().optional(),
  columnId: z.string().uuid(),
  title: z.string().min(1).max(200),
  description: z.string().max(4000).optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const { boardId, orgId, workspaceId, columnId, title, description } = CreateBody.parse(json);

    // position = end of the column
    const [{ c }] = await db
      .select({ c: count() })
      .from(tasks)
      .where(and(eq(tasks.boardId, boardId), eq(tasks.columnId, columnId)));

    const inserted = await db
      .insert(tasks)
      .values({
        boardId,
        orgId: orgId ?? null,
        workspaceId: workspaceId ?? null,
        columnId,
        title,
        description: description ?? null,
        position: Number(c),
      })
      .returning({ id: tasks.id, title: tasks.title, description: tasks.description, columnId: tasks.columnId, position: tasks.position });

    return NextResponse.json({ ok: true, task: inserted[0] });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
  }
}


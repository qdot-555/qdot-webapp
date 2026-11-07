import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser, getUserContext } from "@/lib/auth";
import { db } from "@/data/store";
import { boards, columns } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { collaborationBoardWriteRefusal } from "@/lib/boards/board-kind";

type RouteContext = { params: Promise<{ boardId: string }> };

const ReorderSchema = z.object({
  columnIds: z.array(z.string().uuid()).min(1, "At least one column required"),
});

async function validateBoardAccess(boardId: string) {
  const user = await getServerUser();
  if (!user) return { error: "Unauthorized" as const, status: 401 };

  const ctx = await getUserContext();
  if (!ctx?.activeWorkspace) return { error: "No active workspace" as const, status: 400 };

  const [board] = await db
    .select({ id: boards.id })
    .from(boards)
    .where(and(eq(boards.id, boardId), eq(boards.workspaceId, ctx.activeWorkspace.id)))
    .limit(1);

  if (!board) return { error: "Board not found" as const, status: 404 };
  return { board, ctx };
}

/**
 * POST /api/boards/[boardId]/columns/reorder
 * Reorder columns. Pass array of column IDs in desired order.
 */
export async function POST(req: NextRequest, context: RouteContext) {
  const { boardId } = await context.params;
  const refused = await collaborationBoardWriteRefusal(boardId);
  if (refused) return refused;
  const result = await validateBoardAccess(boardId);
  if ("error" in result) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = ReorderSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message ?? "Validation failed" },
      { status: 400 }
    );
  }

  try {
    await db.transaction(async (tx) => {
      for (let i = 0; i < parse.data.columnIds.length; i++) {
        await tx
          .update(columns)
          .set({ position: i })
          .where(and(eq(columns.id, parse.data.columnIds[i]), eq(columns.boardId, boardId)));
      }
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("Error reordering columns:", e);
    return NextResponse.json({ ok: false, error: "Failed to reorder columns" }, { status: 500 });
  }
}

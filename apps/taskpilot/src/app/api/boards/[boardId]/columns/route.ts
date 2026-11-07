import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser, getUserContext } from "@/lib/auth";
import { db } from "@/data/store";
import { boards, columns, tasks } from "@/db/schema";
import { eq, and, asc } from "drizzle-orm";
import { collaborationBoardWriteRefusal } from "@/lib/boards/board-kind";

type RouteContext = { params: Promise<{ boardId: string }> };

const CreateColumnSchema = z.object({
  name: z.string().min(1, "Column name is required").max(100),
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
 * GET /api/boards/[boardId]/columns
 * List columns for a board
 */
export async function GET(_req: NextRequest, context: RouteContext) {
  const { boardId } = await context.params;
  const result = await validateBoardAccess(boardId);
  if ("error" in result) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }

  try {
    const cols = await db
      .select({
        id: columns.id,
        name: columns.name,
        position: columns.position,
        quickAddEnabled: columns.quickAddEnabled,
        columnKind: columns.columnKind,
      })
      .from(columns)
      .where(eq(columns.boardId, boardId))
      .orderBy(asc(columns.position));

    return NextResponse.json({ ok: true, columns: cols });
  } catch (e) {
    console.error("Error fetching columns:", e);
    return NextResponse.json({ ok: false, error: "Failed to fetch columns" }, { status: 500 });
  }
}

/**
 * POST /api/boards/[boardId]/columns
 * Create a new column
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

  const parse = CreateColumnSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message ?? "Validation failed" },
      { status: 400 }
    );
  }

  try {
    const existingCols = await db
      .select({ position: columns.position })
      .from(columns)
      .where(eq(columns.boardId, boardId));
    const maxPos = existingCols.length === 0 ? 0 : Math.max(...existingCols.map((c) => c.position)) + 1;

    const [inserted] = await db
      .insert(columns)
      .values({ boardId, name: parse.data.name, position: maxPos })
      .returning({
        id: columns.id,
        name: columns.name,
        position: columns.position,
        quickAddEnabled: columns.quickAddEnabled,
        columnKind: columns.columnKind,
      });

    return NextResponse.json({ ok: true, column: inserted }, { status: 201 });
  } catch (e) {
    console.error("Error creating column:", e);
    return NextResponse.json({ ok: false, error: "Failed to create column" }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser, getUserContext } from "@/lib/auth";
import { db } from "@/data/store";
import { boards, columns } from "@/db/schema";
import { eq, asc } from "drizzle-orm";
import { handleApiError } from "@/lib/api-error";
import { API_ERRORS } from "@/lib/constants";

const CreateBoardSchema = z.object({
  name: z.string().min(1, "Board name is required").max(100, "Board name too long"),
});

/**
 * GET /api/boards
 * List all boards for the current workspace
 */
export async function GET(req: NextRequest) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await getUserContext();
  if (!ctx?.activeWorkspace) {
    return NextResponse.json(
      { ok: false, error: "No active workspace. Please select a workspace." },
      { status: 400 },
    );
  }

  try {
    const result = await db
      .select({ id: boards.id, name: boards.name, createdAt: boards.createdAt })
      .from(boards)
      .where(eq(boards.workspaceId, ctx.activeWorkspace.id))
      .orderBy(asc(boards.createdAt));

    return NextResponse.json({ ok: true, boards: result });
  } catch (e) {
    return handleApiError(e, API_ERRORS.BOARDS_LOAD);
  }
}

const DEFAULT_COLUMNS = [
  { name: "To Do", position: 0, columnKind: "backlog" },
  { name: "In Progress", position: 1, columnKind: "active" },
  { name: "Done", position: 2, columnKind: "done" },
];

/**
 * POST /api/boards
 * Create a new board with default columns in the current workspace
 */
export async function POST(req: NextRequest) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await getUserContext();
  if (!ctx?.activeWorkspace) {
    return NextResponse.json(
      { ok: false, error: "No active workspace. Please select a workspace." },
      { status: 400 },
    );
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = CreateBoardSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Validation failed" },
      { status: 400 },
    );
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [board] = await tx
        .insert(boards)
        .values({
          name: parse.data.name,
          workspaceId: ctx.activeWorkspace!.id,
          orgId: ctx.activeWorkspace!.orgId,
        })
        .returning({ id: boards.id, name: boards.name });

      await tx.insert(columns).values(
        DEFAULT_COLUMNS.map((col) => ({
          boardId: board.id,
          name: col.name,
          position: col.position,
          columnKind: col.columnKind,
        })),
      );

      return board;
    });

    return NextResponse.json({ ok: true, board: result }, { status: 201 });
  } catch (e) {
    return handleApiError(e, API_ERRORS.BOARD_CREATE);
  }
}

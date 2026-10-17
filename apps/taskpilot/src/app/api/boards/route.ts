import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser, getUserContext } from "@/lib/auth";
import { db } from "@/data/store";
import { boards, columns, tasks, taskCollaborators, taskAssignees } from "@/db/schema";
import { eq, asc, inArray, and, sql } from "drizzle-orm";
import { pickDefaultBacklogColumn, pickDefaultDoneColumn } from "@/lib/tasks/completion";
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
    const isCollaborator = ctx.activeWorkspace.role === "collaborator";
    const whereClause = isCollaborator
      ? and(
          eq(boards.workspaceId, ctx.activeWorkspace.id),
          sql`exists (
            select 1 from ${tasks} t
            where t.board_id = ${boards.id}
              and (
                exists (select 1 from ${taskCollaborators} tc where tc.task_id = t.id and tc.user_id = ${user.id}::uuid)
                or exists (select 1 from ${taskAssignees} ta where ta.task_id = t.id and ta.user_id = ${user.id}::uuid)
              )
          )`
        )
      : eq(boards.workspaceId, ctx.activeWorkspace.id);

    const result = await db
      .select({ id: boards.id, name: boards.name, createdAt: boards.createdAt })
      .from(boards)
      .where(whereClause)
      .orderBy(asc(boards.createdAt));

    const boardIds = result.map((b) => b.id);
    const doneCols =
      boardIds.length === 0
        ? []
        : await db
            .select({
              id: columns.id,
              boardId: columns.boardId,
              name: columns.name,
              columnKind: columns.columnKind,
              position: columns.position,
            })
            .from(columns)
            .where(inArray(columns.boardId, boardIds));

    const doneByBoard = new Map<string, { id: string; name: string }>();
    const todoByBoard = new Map<string, { id: string; name: string }>();
    for (const boardId of boardIds) {
      const boardCols = doneCols.filter((c) => c.boardId === boardId);
      const done = pickDefaultDoneColumn(boardCols);
      const todo = pickDefaultBacklogColumn(boardCols);
      if (done) doneByBoard.set(boardId, { id: done.id, name: done.name });
      if (todo) todoByBoard.set(boardId, { id: todo.id, name: todo.name });
    }

    return NextResponse.json({
      ok: true,
      boards: result.map((b) => ({
        ...b,
        doneColumn: doneByBoard.get(b.id) ?? null,
        todoColumn: todoByBoard.get(b.id) ?? null,
      })),
    });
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

  if (ctx.activeWorkspace.role === "collaborator" || ctx.activeWorkspace.role === "viewer") {
    return NextResponse.json(
      { ok: false, error: "Collaborators cannot create boards" },
      { status: 403 },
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

      const createdColumns = await tx
        .insert(columns)
        .values(
          DEFAULT_COLUMNS.map((col) => ({
            boardId: board.id,
            name: col.name,
            position: col.position,
            columnKind: col.columnKind,
          })),
        )
        .returning({
          id: columns.id,
          name: columns.name,
          position: columns.position,
          columnKind: columns.columnKind,
        });

      return {
        ...board,
        columns: createdColumns,
      };
    });

    return NextResponse.json({ ok: true, board: result }, { status: 201 });
  } catch (e) {
    return handleApiError(e, API_ERRORS.BOARD_CREATE);
  }
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser, getUserContext, canManageWorkspace } from "@/lib/auth";
import { db } from "@/data/store";
import { boards, columns, columnTransitions } from "@/db/schema";
import { eq, and, asc } from "drizzle-orm";

type RouteContext = { params: Promise<{ boardId: string }> };

const TransitionSchema = z.object({
  fromColumnId: z.string().uuid(),
  toColumnId: z.string().uuid(),
}).refine((t) => t.fromColumnId !== t.toColumnId, {
  message: "fromColumnId and toColumnId must be different",
});

const PutBodySchema = z.object({
  transitions: z.array(TransitionSchema),
});

import { tasks, taskDelegations, memberships } from "@/db/schema";
import { liveDelegationEdgeCondition } from "@/lib/tasks/visibility";
import { inArray, sql } from "drizzle-orm";
import { collaborationBoardWriteRefusal } from "@/lib/boards/board-kind";

async function validateBoardAccess(boardId: string) {
  const user = await getServerUser();
  if (!user) return { error: "Unauthorized" as const, status: 401 };

  const ctx = await getUserContext();
  if (!ctx?.activeWorkspace) return { error: "No active workspace" as const, status: 400 };

  const [board] = await db
    .select({ id: boards.id, workspaceId: boards.workspaceId })
    .from(boards)
    .where(eq(boards.id, boardId))
    .limit(1);

  if (!board) return { error: "Board not found" as const, status: 404 };

  if (board.workspaceId === ctx.activeWorkspace.id) {
    return { board, ctx };
  }

  if (ctx.activeWorkspace.role === "collaborator") {
    const userOrgs = await db
      .select({ orgId: memberships.orgId })
      .from(memberships)
      .where(and(eq(memberships.userId, user.id), eq(memberships.status, "active")));
    const userOrgIds = userOrgs.map((o) => o.orgId);

    const [hasCollabTask] = await db
      .select({ id: tasks.id })
      .from(tasks)
      .innerJoin(
        taskDelegations,
        and(
          eq(taskDelegations.taskId, tasks.id),
          eq(taskDelegations.status, "active"),
          liveDelegationEdgeCondition(taskDelegations.id),
          ctx.activeWorkspace.orgId ? eq(taskDelegations.delegatedByOrgId, ctx.activeWorkspace.orgId) : sql`false`,
          userOrgIds.length > 0 ? inArray(taskDelegations.delegatedToOrgId, userOrgIds) : sql`false`
        )
      )
      .where(eq(tasks.boardId, boardId))
      .limit(1);

    if (hasCollabTask) {
      return { board, ctx };
    }
  }

  return { error: "Board not found" as const, status: 404 };
}

/**
 * GET /api/boards/[boardId]/workflow
 * Fetch workflow configuration (columns + transitions).
 * Readable by any workspace member with board access so the UI can enforce transitions.
 */
export async function GET(_req: NextRequest, context: RouteContext) {
  const { boardId } = await context.params;
  const result = await validateBoardAccess(boardId);
  if ("error" in result) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }

  try {
    const [cols, transitions] = await Promise.all([
      db
        .select({
          id: columns.id,
          name: columns.name,
          position: columns.position,
          quickAddEnabled: columns.quickAddEnabled,
          columnKind: columns.columnKind,
        })
        .from(columns)
        .where(eq(columns.boardId, boardId))
        .orderBy(asc(columns.position)),
      db
        .select({
          fromColumnId: columnTransitions.fromColumnId,
          toColumnId: columnTransitions.toColumnId,
        })
        .from(columnTransitions)
        .where(eq(columnTransitions.boardId, boardId))
        .then((rows) =>
          rows.map((t) => ({
            fromColumnId: t.fromColumnId,
            toColumnId: t.toColumnId,
          }))
        )
        .catch((transitionsErr) => {
          // column_transitions table may not exist if migration not yet applied
          console.warn("Workflow transitions query failed (table may not exist):", transitionsErr);
          return [] as { fromColumnId: string; toColumnId: string }[];
        }),
    ]);

    return NextResponse.json({
      ok: true,
      workflow: {
        boardId,
        columns: cols,
        transitions,
      },
    });
  } catch (e) {
    console.error("Error fetching workflow:", e);
    return NextResponse.json({ ok: false, error: "Failed to fetch workflow" }, { status: 500 });
  }
}

/**
 * PUT /api/boards/[boardId]/workflow
 * Replace workflow configuration
 */
export async function PUT(req: NextRequest, context: RouteContext) {
  const { boardId } = await context.params;
  const refused = await collaborationBoardWriteRefusal(boardId);
  if (refused) return refused;
  const result = await validateBoardAccess(boardId);
  if ("error" in result) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }

  const workspace = result.ctx.activeWorkspace;
  if (!workspace || !canManageWorkspace(workspace.role)) {
    return NextResponse.json(
      { ok: false, error: "Only admins and owners can manage workflow" },
      { status: 403 }
    );
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = PutBodySchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message ?? "Validation failed" },
      { status: 400 }
    );
  }

  const { transitions } = parse.data;

  try {
    const cols = await db
      .select({ id: columns.id })
      .from(columns)
      .where(eq(columns.boardId, boardId));
    const columnIds = new Set(cols.map((c) => c.id));

    for (const t of transitions) {
      if (!columnIds.has(t.fromColumnId) || !columnIds.has(t.toColumnId)) {
        return NextResponse.json(
          { ok: false, error: "All fromColumnId and toColumnId must belong to this board" },
          { status: 400 }
        );
      }
    }

    await db.transaction(async (tx) => {
      await tx.delete(columnTransitions).where(eq(columnTransitions.boardId, boardId));

      if (transitions.length > 0) {
        const seen = new Set<string>();
        const uniqueRows: Array<{
          boardId: string;
          fromColumnId: string;
          toColumnId: string;
        }> = [];
        for (const t of transitions) {
          const key = `${t.fromColumnId}:${t.toColumnId}`;
          if (seen.has(key)) continue;
          seen.add(key);
          uniqueRows.push({
            boardId,
            fromColumnId: t.fromColumnId,
            toColumnId: t.toColumnId,
          });
        }
        if (uniqueRows.length > 0) {
          await tx.insert(columnTransitions).values(uniqueRows);
        }
      }
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("Error saving workflow:", e);
    return NextResponse.json({ ok: false, error: "Failed to save workflow" }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { getServerUser, getUserContext } from "@/lib/auth";
import { db } from "@/data/store";
import { boards, columns, customers, taskCustomers, tasks } from "@/db/schema";
import { and, desc, eq } from "drizzle-orm";

type RouteContext = { params: Promise<{ customerId: string }> };

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

/**
 * GET /api/customers/[customerId]/tasks
 * List recent tasks linked to a customer in the active workspace.
 */
export async function GET(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await getUserContext();
  if (!ctx?.activeWorkspace) {
    return NextResponse.json(
      { ok: false, error: "No active workspace. Please select a workspace." },
      { status: 400 }
    );
  }

  const { customerId } = await context.params;
  const limitParam = Number(req.nextUrl.searchParams.get("limit") ?? DEFAULT_LIMIT);
  const limit = Number.isFinite(limitParam)
    ? Math.min(Math.max(1, Math.floor(limitParam)), MAX_LIMIT)
    : DEFAULT_LIMIT;

  try {
    const customer = await db
      .select({ id: customers.id })
      .from(customers)
      .where(
        and(
          eq(customers.id, customerId),
          eq(customers.workspaceId, ctx.activeWorkspace.id)
        )
      )
      .limit(1)
      .then((rows) => rows[0]);

    if (!customer) {
      return NextResponse.json({ ok: false, error: "Customer not found" }, { status: 404 });
    }

    const rows = await db
      .select({
        id: tasks.id,
        title: tasks.title,
        boardId: tasks.boardId,
        boardName: boards.name,
        columnName: columns.name,
        dueDate: tasks.dueDate,
        updatedAt: tasks.updatedAt,
      })
      .from(taskCustomers)
      .innerJoin(tasks, eq(tasks.id, taskCustomers.taskId))
      .innerJoin(boards, eq(boards.id, tasks.boardId))
      .innerJoin(columns, eq(columns.id, tasks.columnId))
      .where(
        and(
          eq(taskCustomers.customerId, customerId),
          eq(boards.workspaceId, ctx.activeWorkspace.id)
        )
      )
      .orderBy(desc(tasks.updatedAt))
      .limit(limit);

    return NextResponse.json({
      ok: true,
      tasks: rows.map((row) => ({
        id: row.id,
        title: row.title,
        boardId: row.boardId,
        boardName: row.boardName,
        columnName: row.columnName,
        dueDate: row.dueDate ? row.dueDate.toISOString() : null,
        updatedAt: row.updatedAt.toISOString(),
      })),
    });
  } catch (e) {
    console.error("Error fetching customer tasks:", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}

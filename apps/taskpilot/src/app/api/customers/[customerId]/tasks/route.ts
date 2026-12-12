import { NextRequest, NextResponse } from "next/server";
import { getServerUser, getUserContext } from "@/lib/auth";
import { db } from "@/data/store";
import { boards, columns, customers, taskCustomers, tasks } from "@/db/schema";
import { and, desc, eq } from "drizzle-orm";
import { listOpenCustomerTasks } from "@/lib/customers/open-tasks";

type RouteContext = { params: Promise<{ customerId: string }> };

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;
const OPEN_MAX_LIMIT = 200;

/**
 * GET /api/customers/[customerId]/tasks
 * List tasks linked to a customer in the active workspace.
 * Query: open=true for incomplete tasks; limit (default 10, or 100 when open).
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
  const openOnly = req.nextUrl.searchParams.get("open") === "true";
  const defaultLimit = openOnly ? 100 : DEFAULT_LIMIT;
  const maxLimit = openOnly ? OPEN_MAX_LIMIT : MAX_LIMIT;
  const limitParam = Number(req.nextUrl.searchParams.get("limit") ?? defaultLimit);
  const limit = Number.isFinite(limitParam)
    ? Math.min(Math.max(1, Math.floor(limitParam)), maxLimit)
    : defaultLimit;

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

    if (openOnly) {
      const { tasks: openTasks, truncated } = await listOpenCustomerTasks(db, {
        customerId,
        workspaceId: ctx.activeWorkspace.id,
        limit,
      });
      return NextResponse.json({ ok: true, tasks: openTasks, truncated });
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
    return handleApiError(e, "An unexpected error occurred");
  }
}
import { handleApiError } from "@/lib/api-error";

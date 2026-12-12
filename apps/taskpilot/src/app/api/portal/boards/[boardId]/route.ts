import { NextResponse } from "next/server";
import { db } from "@/data/store";
import { tasks, boards, columns, customers, taskCustomers, memberships } from "@/db/schema";
import { eq, and, inArray, asc } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { loadTaskCustomersByTaskIds } from "@/lib/tasks/customers";
import { loadTaskAssigneesByTaskIds } from "@/lib/tasks/assignees";
import { portalCustomerForUser } from "@/lib/customers/portal";

type RouteContext = { params: Promise<{ boardId: string }> };

/**
 * GET /api/portal/boards/[boardId]
 * Returns board data with only tasks belonging to the current user (as customer).
 * Authorization: user must be a customer for at least one task on this board.
 */
export async function GET(_req: Request, context: RouteContext) {
  const user = await getServerUser();
  if (!user?.id) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { boardId } = await context.params;

  try {
    const myCustomers = await db
      .select({ id: customers.id })
      .from(customers)
      .where(portalCustomerForUser(user.id));

    if (myCustomers.length === 0) {
      return NextResponse.json({ ok: false, error: "No customer profile found" }, { status: 403 });
    }

    const customerIds = myCustomers.map((c) => c.id);

    const [boardRow] = await db
      .select({ id: boards.id, name: boards.name, orgId: boards.orgId, workspaceId: boards.workspaceId })
      .from(boards)
      .where(eq(boards.id, boardId))
      .limit(1);

    if (!boardRow) {
      return NextResponse.json({ ok: false, error: "Board not found" }, { status: 404 });
    }

    const cols = await db
      .select({ id: columns.id, name: columns.name, position: columns.position })
      .from(columns)
      .where(eq(columns.boardId, boardId))
      .orderBy(asc(columns.position));

    const visibleTaskIds = await db
      .selectDistinct({ taskId: taskCustomers.taskId })
      .from(taskCustomers)
      .innerJoin(tasks, eq(tasks.id, taskCustomers.taskId))
      .where(
        and(eq(tasks.boardId, boardId), inArray(taskCustomers.customerId, customerIds))
      );

    const taskIdList = visibleTaskIds.map((r) => r.taskId);

    const taskRows =
      taskIdList.length === 0
        ? []
        : await db
            .select({
              id: tasks.id,
              title: tasks.title,
              description: tasks.description,
              columnId: tasks.columnId,
              position: tasks.position,
              priority: tasks.priority,
              dueDate: tasks.dueDate,
            })
            .from(tasks)
            .where(inArray(tasks.id, taskIdList))
            .orderBy(asc(tasks.position));

    const taskIds = taskRows.map((t) => t.id);
    const [customersByTaskId, assigneesByTaskId, orgMembers] = await Promise.all([
      loadTaskCustomersByTaskIds(db, taskIds),
      loadTaskAssigneesByTaskIds(db, taskIds),
      boardRow.orgId
        ? db
            .select({ userId: memberships.userId })
            .from(memberships)
            .where(
              and(
                eq(memberships.orgId, boardRow.orgId),
                eq(memberships.status, "active"),
                inArray(memberships.role, ["owner", "admin", "member", "viewer"])
              )
            )
        : Promise.resolve([]),
    ]);

    const regularOrgMemberIds = new Set(orgMembers.map((m) => m.userId));

    const tasksForCustomer = taskRows.map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      columnId: t.columnId,
      position: t.position,
      priority: t.priority,
      assignees: (assigneesByTaskId.get(t.id) ?? []).filter((a) =>
        regularOrgMemberIds.has(a.userId)
      ),
      customers: customersByTaskId.get(t.id) ?? [],
      dueDate: t.dueDate?.toISOString() ?? null,
    }));

    return NextResponse.json({
      ok: true,
      board: {
        id: boardRow.id,
        name: boardRow.name,
        orgId: boardRow.orgId ?? "",
        workspaceId: boardRow.workspaceId ?? "",
      },
      columns: cols,
      tasks: tasksForCustomer,
    });
  } catch (e) {
    console.error("[Portal] GET board error:", e);
    return handleApiError(e, "An unexpected error occurred");
  }
}
import { handleApiError } from "@/lib/api-error";

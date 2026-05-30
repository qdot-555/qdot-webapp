import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth";
import { db } from "@/data/store";
import { tasks, boards, columns, customers, profiles } from "@/db/schema";
import { eq, and, inArray, asc } from "drizzle-orm";
import BoardClient from "@/app/board/[boardId]/BoardClient";

type PageContext = { params: Promise<{ boardId: string }> };

export default async function PortalBoardPage(context: PageContext) {
  const user = await getServerUser();
  if (!user) redirect("/login");

  const { boardId } = await context.params;

  const myCustomers = await db
    .select({ id: customers.id })
    .from(customers)
    .where(eq(customers.userId, user.id));

  if (myCustomers.length === 0) {
    redirect("/portal");
  }

  const customerIds = myCustomers.map((c) => c.id);

  const [boardRow] = await db
    .select({ id: boards.id, name: boards.name, orgId: boards.orgId, workspaceId: boards.workspaceId })
    .from(boards)
    .where(eq(boards.id, boardId))
    .limit(1);

  if (!boardRow) {
    redirect("/portal");
  }

  const cols = await db
    .select({
      id: columns.id,
      name: columns.name,
      position: columns.position,
      quickAddEnabled: columns.quickAddEnabled,
    })
    .from(columns)
    .where(eq(columns.boardId, boardId))
    .orderBy(asc(columns.position));

  const taskRows = await db
    .select({
      id: tasks.id,
      title: tasks.title,
      description: tasks.description,
      columnId: tasks.columnId,
      position: tasks.position,
      priority: tasks.priority,
      assigneeUserId: tasks.assigneeUserId,
      customerId: tasks.customerId,
      dueDate: tasks.dueDate,
      createdAt: tasks.createdAt,
      updatedAt: tasks.updatedAt,
      assigneeDisplayName: profiles.displayName,
      assigneeAvatarUrl: profiles.avatarUrl,
      customerName: customers.customerName,
    })
    .from(tasks)
    .leftJoin(profiles, eq(profiles.userId, tasks.assigneeUserId))
    .leftJoin(customers, eq(tasks.customerId, customers.id))
    .where(
      and(
        eq(tasks.boardId, boardId),
        inArray(tasks.customerId, customerIds)
      )
    )
    .orderBy(asc(tasks.position));

  const tasksForCustomer = taskRows.map((t) => ({
    id: t.id,
    title: t.title,
    description: t.description,
    columnId: t.columnId,
    position: t.position,
    priority: t.priority,
    assigneeUserId: t.assigneeUserId,
    customerId: t.customerId ?? null,
    dueDate: t.dueDate?.toISOString() ?? null,
    createdAt: t.createdAt?.toISOString() ?? null,
    updatedAt: t.updatedAt?.toISOString() ?? null,
    assigneeDisplayName: t.assigneeDisplayName ?? null,
    assigneeAvatarUrl: t.assigneeAvatarUrl ?? null,
    customerName: t.customerName ?? null,
  }));

  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-hidden" data-tour="portal-board-view">
      <BoardClient
        boardName={boardRow.name}
        boardId={boardId}
        boardOrgId={boardRow.orgId ?? ""}
        boardWorkspaceId={boardRow.workspaceId ?? ""}
        columns={cols}
        tasks={tasksForCustomer}
        currentUserId={user.id}
        readOnly
      />
    </div>
  );
}

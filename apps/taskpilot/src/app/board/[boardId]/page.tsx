import { redirect } from "next/navigation";
import { getUserContext, canManageWorkspace } from "@/lib/auth";
import { db } from "@/data/store";
import { boards, columns, tasks, profiles } from "@/db/schema";
import { eq, asc, and } from "drizzle-orm";
import BoardClient from "./BoardClient";

export default async function BoardPage(context: { readonly params: Promise<{ readonly boardId: string }> }) {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login");

  if (!ctx.activeWorkspace) {
    redirect("/dashboard");
  }

  const { boardId } = await context.params;

  const boardRow = (await db
    .select({ id: boards.id, name: boards.name, orgId: boards.orgId, workspaceId: boards.workspaceId })
    .from(boards)
    .where(and(eq(boards.id, boardId), eq(boards.workspaceId, ctx.activeWorkspace.id)))
    .limit(1))[0];

  if (!boardRow) {
    redirect("/board");
  }

  const cols = await db
    .select({ id: columns.id, name: columns.name, position: columns.position })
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
      recurrenceType: tasks.recurrenceType,
      recurrenceConfig: tasks.recurrenceConfig,
      recurrenceTemplateId: tasks.recurrenceTemplateId,
      assigneeDisplayName: profiles.displayName,
      assigneeAvatarUrl: profiles.avatarUrl,
    })
    .from(tasks)
    .leftJoin(profiles, eq(profiles.userId, tasks.assigneeUserId))
    .where(eq(tasks.boardId, boardId))
    .orderBy(asc(tasks.position));

  const tasksWithAssignee = taskRows.map((t) => ({
    id: t.id,
    title: t.title,
    description: t.description,
    columnId: t.columnId,
    position: t.position,
    priority: t.priority,
    assigneeUserId: t.assigneeUserId,
    customerId: t.customerId ?? null,
    dueDate: t.dueDate?.toISOString() ?? null,
    assigneeDisplayName: t.assigneeDisplayName ?? null,
    assigneeAvatarUrl: t.assigneeAvatarUrl ?? null,
    recurrenceType: t.recurrenceType ?? null,
    recurrenceConfig: (t.recurrenceConfig ?? null) as Record<string, unknown> | null,
    recurrenceTemplateId: t.recurrenceTemplateId ?? null,
  }));

  return (
    <BoardClient
      boardName={boardRow.name}
      boardId={boardId}
      boardOrgId={boardRow.orgId ?? ""}
      boardWorkspaceId={ctx.activeWorkspace.id}
      columns={cols}
      tasks={tasksWithAssignee}
      canManageWorkflow={canManageWorkspace(ctx.activeWorkspace.role)}
    />
  );
}

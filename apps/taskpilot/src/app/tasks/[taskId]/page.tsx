import { redirect } from "next/navigation";
import { getUserContext } from "@/lib/auth";
import { db } from "@/data/store";
import { tasks, boards, columns, organizations, taskDelegations, memberships, profiles } from "@/db/schema";
import { eq, and, isNull, asc } from "drizzle-orm";
import {
  editableTaskFields,
  filterAssigneesForRelationship,
  getTaskRelationshipContext,
} from "@/lib/tasks/task-access";
import { liveDelegationEdgeCondition } from "@/lib/tasks/visibility";
import { loadTaskAssigneesByTaskIds } from "@/lib/tasks/assignees";
import { loadTaskCustomersByTaskIds } from "@/lib/tasks/customers";
import BoardAccessDenied from "@/components/access/BoardAccessDenied";
import { TaskDetailClient } from "./TaskDetailClient";
import type { TaskDTO, ColumnDTO } from "@/components/board/board-types";

export default async function TaskDetailPage({
  params,
}: {
  params: Promise<{ taskId: string }>;
}) {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login");

  if (!ctx.activeWorkspace) {
    redirect("/dashboard");
  }

  const { taskId } = await params;

  const relCtx = await getTaskRelationshipContext(
    db,
    taskId,
    ctx.id,
    ctx.activeWorkspace.orgId
  );

  if (!relCtx || !relCtx.canViewTask) {
    return <BoardAccessDenied reason="no_access" resource="task" />;
  }

  const [taskRow] = await db
    .select({
      id: tasks.id,
      title: tasks.title,
      description: tasks.description,
      priority: tasks.priority,
      dueDate: tasks.dueDate,
      originalEstimateMinutes: tasks.originalEstimateMinutes,
      remainingEstimateMinutes: tasks.remainingEstimateMinutes,
      completedAt: tasks.completedAt,
      position: tasks.position,
      columnId: tasks.columnId,
      boardId: tasks.boardId,
      orgId: tasks.orgId,
      workspaceId: tasks.workspaceId,
      createdAt: tasks.createdAt,
      updatedAt: tasks.updatedAt,
      boardName: boards.name,
      columnName: columns.name,
    })
    .from(tasks)
    .leftJoin(boards, eq(boards.id, tasks.boardId))
    .leftJoin(columns, eq(columns.id, tasks.columnId))
    .where(eq(tasks.id, taskId))
    .limit(1);

  if (!taskRow) {
    return <BoardAccessDenied reason="not_found" resource="task" />;
  }

  // Load all board columns for workflow transitions
  let boardColumns: ColumnDTO[] = [];
  try {
    const colRows = await db
      .select({
        id: columns.id,
        name: columns.name,
        position: columns.position,
        columnKind: columns.columnKind,
        quickAddEnabled: columns.quickAddEnabled,
      })
      .from(columns)
      .where(eq(columns.boardId, taskRow.boardId))
      .orderBy(asc(columns.position));

    boardColumns = colRows.map((c) => ({
      id: c.id,
      name: c.name,
      position: c.position,
      columnKind: c.columnKind,
      quickAddEnabled: c.quickAddEnabled,
    }));
  } catch {
    // Graceful fallback
  }

  // Load assignees: the caller's own organization's team only
  let assignees: Array<{ userId: string; displayName: string | null; avatarUrl: string | null; isUpstreamLocked?: boolean }> = [];
  try {
    const assigneeMap = await loadTaskAssigneesByTaskIds(db, [taskId]);
    const all = assigneeMap.get(taskId) || [];
    const list = relCtx ? filterAssigneesForRelationship(all, relCtx) : all;
    assignees = list.map((a) => ({
      userId: a.userId,
      displayName: a.displayName ?? null,
      avatarUrl: a.avatarUrl ?? null,
      isUpstreamLocked: a.isUpstreamLocked,
    }));
  } catch {
    // Graceful fallback
  }

  // Load members of caller's active organization for assignment
  const targetMemberOrgId = ctx.activeWorkspace.orgId || taskRow.orgId;
  let members: Array<{ userId: string; displayName: string; avatarUrl: string | null; role?: string }> = [];
  if (targetMemberOrgId) {
    try {
      const memberRows = await db
        .select({
          userId: memberships.userId,
          role: memberships.role,
          displayName: profiles.displayName,
          avatarUrl: profiles.avatarUrl,
        })
        .from(memberships)
        .innerJoin(profiles, eq(profiles.userId, memberships.userId))
        .where(
          and(
            eq(memberships.orgId, targetMemberOrgId),
            eq(memberships.status, "active")
          )
        );

      members = memberRows.map((m) => ({
        userId: m.userId,
        displayName: m.displayName || "Member",
        avatarUrl: m.avatarUrl ?? null,
        role: m.role,
      }));
    } catch {
      // Graceful fallback
    }
  }

  // Load customers if relationship allows
  let customers: Array<{ id: string; customerName: string; companyName?: string | null }> = [];
  if (relCtx.canViewCustomer) {
    try {
      const customerMap = await loadTaskCustomersByTaskIds(db, [taskId]);
      customers = customerMap.get(taskId) || [];
    } catch {
      // Graceful fallback
    }
  }

  // Resolve delegating org name if delegated
  let delegatingOrgName: string | null = null;
  if (relCtx.relationship === "DIRECT_DELEGATE" || relCtx.relationship === "DOWNSTREAM_DELEGATE") {
    const [delRow] = await db
      .select({ delegatedByOrgId: taskDelegations.delegatedByOrgId })
      .from(taskDelegations)
      .where(
        and(
          eq(taskDelegations.taskId, taskId),
          ctx.activeWorkspace.orgId ? eq(taskDelegations.delegatedToOrgId, ctx.activeWorkspace.orgId) : undefined,
          eq(taskDelegations.status, "active"),
          isNull(taskDelegations.revokedAt),
          liveDelegationEdgeCondition(taskDelegations.id)
        )
      )
      .limit(1);

    if (delRow?.delegatedByOrgId) {
      const [delOrg] = await db
        .select({ name: organizations.name })
        .from(organizations)
        .where(eq(organizations.id, delRow.delegatedByOrgId))
        .limit(1);
      delegatingOrgName = delOrg?.name ?? null;
    }
  }

  const initialTask: TaskDTO = {
    id: taskRow.id,
    columnId: taskRow.columnId,
    title: taskRow.title,
    description: taskRow.description || "",
    priority: (taskRow.priority as "low" | "medium" | "high" | "urgent") || "medium",
    position: taskRow.position ?? 0,
    dueDate: taskRow.dueDate ? taskRow.dueDate.toISOString() : null,
    completedAt: taskRow.completedAt ? taskRow.completedAt.toISOString() : null,
    originalEstimateMinutes: taskRow.originalEstimateMinutes,
    remainingEstimateMinutes: taskRow.remainingEstimateMinutes,
    createdAt: taskRow.createdAt ? taskRow.createdAt.toISOString() : new Date().toISOString(),
    updatedAt: taskRow.updatedAt ? taskRow.updatedAt.toISOString() : new Date().toISOString(),
    assignees,
    collaborators: [],
    customers,
  };

  const initialColumn: ColumnDTO = {
    id: taskRow.columnId,
    name: taskRow.columnName || "In Progress",
    columnKind: "active",
    position: 0,
    quickAddEnabled: false,
  };

  return (
    <TaskDetailClient
      task={initialTask}
      column={initialColumn}
      columns={boardColumns.length > 0 ? boardColumns : [initialColumn]}
      members={members}
      boardId={taskRow.boardId}
      boardOrgId={taskRow.orgId}
      boardWorkspaceId={taskRow.workspaceId}
      boardName={taskRow.boardName || "Board"}
      currentUserId={ctx.id}
      currentUserRole={ctx.activeWorkspace.role}
      workspaceName={ctx.activeWorkspace.name}
      delegatingOrgName={delegatingOrgName}
      editableFields={[...editableTaskFields(relCtx)]}
    />
  );
}

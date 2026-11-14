import { db } from "@/data/store";
import { tasks, boards, columns, memberships, organizations, profiles, taskDelegations } from "@/db/schema";
import { and, eq, asc } from "drizzle-orm";
import type { UserContext } from "@/lib/auth";
import {
  editableTaskFields,
  filterAssigneesForRelationship,
  getTaskRelationshipContext,
} from "@/lib/tasks/task-access";
import { loadTaskAssigneesByTaskIds } from "@/lib/tasks/assignees";
import { DELEGATED_BOARD_LABEL, isDelegateContext, loadUpstreamCustomer } from "@/lib/tasks/collaboration-display";
import { loadTaskCustomersByTaskIds } from "@/lib/tasks/customers";
import type { TaskDTO, ColumnDTO } from "@/components/board/board-types";
import type { TaskDetailClientProps } from "./TaskDetailClient";

export type TaskDetailView =
  | { kind: "denied"; reason: "no_access" | "not_found" }
  | { kind: "ok"; boardId: string; delegate: boolean; props: TaskDetailClientProps };

/**
 * Everything the task detail shows, for this caller and active organization, decided on the
 * server: the per-task access rule, the caller's own assignees, customers only when allowed,
 * and for a collaborator a neutral board label, its upstream organization and no owner-org
 * identity. Used by the task page and by the delegated board projection.
 */
export async function loadTaskDetailView(ctx: UserContext, taskId: string): Promise<TaskDetailView> {
  const activeWorkspace = ctx.activeWorkspace!;
  const relCtx = await getTaskRelationshipContext(
    db,
    taskId,
    ctx.id,
    activeWorkspace.orgId
  );

  if (!relCtx || !relCtx.canViewTask) return { kind: "denied", reason: "no_access" };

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

  if (!taskRow) return { kind: "denied", reason: "not_found" };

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
  const targetMemberOrgId = activeWorkspace.orgId || taskRow.orgId;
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

  // A collaborator's view: its immediate upstream organization as customer, a neutral board
  // label and no owner-org identity (the owner's board name and ids stay private).
  const delegate = isDelegateContext(relCtx);
  const upstreamCustomer = await loadUpstreamCustomer(db, relCtx);
  const delegatingOrgName = upstreamCustomer?.name ?? null;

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

  return {
    kind: "ok",
    boardId: taskRow.boardId,
    delegate,
    props: {
      task: initialTask,
      column: initialColumn,
      columns: boardColumns.length > 0 ? boardColumns : [initialColumn],
      members,
      boardId: taskRow.boardId,
      boardOrgId: delegate ? "" : taskRow.orgId,
      boardWorkspaceId: delegate ? "" : taskRow.workspaceId,
      // A collaborator's task says whose collaboration it is ("Shared by …"), not "Delegated tasks".
      boardName: delegate
        ? relCtx.isCollaborationTask
          ? `Shared by ${delegatingOrgName ?? "a collaborator"}`
          : DELEGATED_BOARD_LABEL
        : taskRow.boardName || "Board",
      upstreamCustomer,
      collaboratorView: delegate,
      currentUserId: ctx.id,
      currentUserRole: activeWorkspace.role,
      workspaceName: activeWorkspace.name,
      delegatingOrgName,
      editableFields: [...editableTaskFields(relCtx)],
      isCollaborationTask: Boolean(relCtx.isCollaborationTask),
      collaborationRecord: relCtx.endedCollaborationRecord ? await loadCollaborationRecordNotice(relCtx.delegationId) : null,
    },
  };
}

/** Why and by whom a stopped collaboration ended (the partner's read-only record). */
async function loadCollaborationRecordNotice(delegationId: string | null) {
  if (!delegationId) return null;
  const [edge] = await db
    .select({ reason: taskDelegations.endedReason, endedAt: taskDelegations.endedAt, endedByOrgName: organizations.name })
    .from(taskDelegations)
    .leftJoin(organizations, eq(organizations.id, taskDelegations.endedByOrgId))
    .where(eq(taskDelegations.id, delegationId))
    .limit(1);
  return edge ? { reason: edge.reason, endedAt: edge.endedAt ? edge.endedAt.toISOString() : null, endedByOrgName: edge.endedByOrgName } : null;
}

import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/data/store";
import { memberships, organizations, taskDelegations, tasks } from "@/db/schema";
import { getServerUser } from "@/lib/auth";
import { excludeArchivedClonesCondition } from "@/lib/tasks/clone-exclusion";
import { DELEGATION_MANAGER_ROLES } from "@/lib/tasks/delegation-service";

type RouteContext = {
  params: Promise<{ orgId: string }>;
};

/**
 * GET /api/organizations/[orgId]/delegations/incoming
 * Returns pending incoming task delegations for the specified organization.
 */
export async function GET(
  _req: NextRequest,
  context: RouteContext
) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { orgId } = await context.params;

    // Verify user is an active owner/admin of orgId
    const [membership] = await db
      .select({ role: memberships.role })
      .from(memberships)
      .where(
        and(
          eq(memberships.orgId, orgId),
          eq(memberships.userId, user.id),
          eq(memberships.status, "active")
        )
      )
      .limit(1);

    // The queue is for the owners/admins who can accept or decline what is in it.
    if (!membership || !DELEGATION_MANAGER_ROLES.includes(membership.role)) {
      return NextResponse.json({ ok: false, error: "Access denied" }, { status: 403 });
    }

    // Query pending incoming delegations
    const pendingRows = await db
      .select({
        id: taskDelegations.id,
        taskId: taskDelegations.taskId,
        taskTitle: tasks.title,
        taskPriority: tasks.priority,
        boardId: tasks.boardId,
        delegatedByOrgId: taskDelegations.delegatedByOrgId,
        delegatedToOrgId: taskDelegations.delegatedToOrgId,
        status: taskDelegations.status,
        notes: taskDelegations.notes,
        waitingNote: taskDelegations.waitingNote,
        parentTaskId: tasks.parentTaskId,
        createdAt: taskDelegations.createdAt,
      })
      .from(taskDelegations)
      .innerJoin(tasks, eq(tasks.id, taskDelegations.taskId))
      .where(
        and(
          eq(taskDelegations.delegatedToOrgId, orgId),
          eq(taskDelegations.status, "pending"),
          isNull(taskDelegations.revokedAt),
          excludeArchivedClonesCondition()
        )
      )
      .orderBy(desc(taskDelegations.createdAt));

    if (pendingRows.length === 0) {
      return NextResponse.json({ ok: true, delegations: [] });
    }

    // Resolve delegating org names
    const delegatingOrgIds = Array.from(new Set(pendingRows.map((r) => r.delegatedByOrgId)));
    const orgRows = await db
      .select({ id: organizations.id, name: organizations.name })
      .from(organizations)
      .where(inArray(organizations.id, delegatingOrgIds));

    const orgNameMap = new Map(orgRows.map((o) => [o.id, o.name]));

    const delegations = pendingRows.map((r) => ({
      id: r.id,
      taskId: r.taskId,
      taskTitle: r.taskTitle,
      taskPriority: r.taskPriority,
      boardId: r.boardId,
      delegatedByOrgId: r.delegatedByOrgId,
      delegatedByOrgName: orgNameMap.get(r.delegatedByOrgId) || "Partner Organization",
      delegatedToOrgId: r.delegatedToOrgId,
      status: r.status,
      notes: r.notes,
      // A collaboration (migration 0077): declined with a reason, and may say what it waits on.
      isCollaboration: r.parentTaskId !== null,
      waitingNote: r.waitingNote,
      createdAt: r.createdAt ? r.createdAt.toISOString() : null,
    }));

    return NextResponse.json({ ok: true, delegations });
  } catch (err) {
    console.error("GET /api/organizations/[orgId]/delegations/incoming error:", err);
    return NextResponse.json({ ok: false, error: "Internal server error" }, { status: 500 });
  }
}

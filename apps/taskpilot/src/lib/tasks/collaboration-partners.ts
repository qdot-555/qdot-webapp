import { and, eq, inArray, ne, or, sql } from "drizzle-orm";
import { boards, columns, memberships, organizations, taskDelegations, tasks } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";
import { excludeArchivedClonesCondition } from "@/lib/tasks/clone-exclusion";
import { DELEGATED_BOARD_LABEL } from "@/lib/tasks/collaboration-display";
import { delegatedBoardTaskHref } from "@/lib/tasks/collaboration-links";
import { getTaskRelationshipContext } from "@/lib/tasks/task-access";
import { acceptedCollaborationRecordCondition, liveDelegationEdgeCondition } from "@/lib/tasks/visibility";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PartnerTask = {
  id: string;
  title: string;
  priority: string;
  status: string | null;
  completed: boolean;
  /** "to_partner": the caller's org delegated it to the partner; "from_partner": the reverse. */
  direction: "to_partner" | "from_partner";
  boardId: string;
  /** True when the task is on the caller's own organization's board. */
  ownBoard: boolean;
  /** The caller's own board name, or a neutral label for another org's board. */
  boardLabel: string;
  /**
   * A collaboration the caller's org started opens its own task (the one it collaborates from)
   * on that task's board; the collaboration is one of its Collaborations there. Null otherwise.
   */
  openHref?: string | null;
  /** A stopped collaboration: kept as a read-only record. */
  ended?: boolean;
  /** On a partnership's collaboration board (migration 0080). */
  isPartnershipBoard?: boolean;
};

export type PartnerCollaboration = {
  partner: { id: string; name: string };
  tasks: PartnerTask[];
};

/**
 * The collaboration view of one partner organization, from the caller's active organization
 * (Decision C: immediate neighbours only). It exists only when the partner is an immediate
 * neighbour on a live delegation edge, and lists only the tasks shared over such an edge between
 * the two organizations that the caller may open. Anything else returns `null` (not found) —
 * no organization lookup happens before the relationship is proven.
 */
export async function loadPartnerCollaboration(
  db: DbExecutor,
  args: { userId: string; callerOrgId: string | null | undefined; partnerOrgId: string }
): Promise<PartnerCollaboration | null> {
  const { userId, callerOrgId, partnerOrgId } = args;
  if (!callerOrgId || !UUID_RE.test(partnerOrgId) || partnerOrgId === callerOrgId) return null;

  // The caller must be a working member of its active organization (not a legacy collaborator).
  const [membership] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, callerOrgId),
        eq(memberships.userId, userId),
        eq(memberships.status, "active"),
        ne(memberships.role, "collaborator")
      )
    )
    .limit(1);
  if (!membership) return null;

  const edges = await db
    .select({
      taskId: taskDelegations.taskId,
      delegatedByOrgId: taskDelegations.delegatedByOrgId,
      status: taskDelegations.status,
    })
    .from(taskDelegations)
    .where(
      and(
        or(
          and(eq(taskDelegations.delegatedByOrgId, callerOrgId), eq(taskDelegations.delegatedToOrgId, partnerOrgId)),
          and(eq(taskDelegations.delegatedByOrgId, partnerOrgId), eq(taskDelegations.delegatedToOrgId, callerOrgId))
        ),
        // Live work, and the stopped collaborations both organizations keep as their record.
        or(
          and(eq(taskDelegations.status, "active"), liveDelegationEdgeCondition(taskDelegations.id)),
          acceptedCollaborationRecordCondition(taskDelegations.id)
        )
      )
    );
  if (edges.length === 0) return null;

  const directionByTask = new Map<string, PartnerTask["direction"]>();
  const endedTasks = new Set<string>();
  for (const e of edges) {
    directionByTask.set(e.taskId, e.delegatedByOrgId === callerOrgId ? "to_partner" : "from_partner");
    if (e.status === "revoked") endedTasks.add(e.taskId);
  }

  const rows = await db
    .select({
      id: tasks.id,
      title: tasks.title,
      priority: tasks.priority,
      completedAt: tasks.completedAt,
      boardId: tasks.boardId,
      taskOrgId: tasks.orgId,
      boardName: boards.name,
      columnName: columns.name,
      parentTaskId: tasks.parentTaskId,
      boardKind: boards.kind,
      updatedAt: tasks.updatedAt,
    })
    .from(tasks)
    .leftJoin(boards, eq(boards.id, tasks.boardId))
    .leftJoin(columns, eq(columns.id, tasks.columnId))
    .where(and(inArray(tasks.id, [...directionByTask.keys()]), excludeArchivedClonesCondition()))
    .orderBy(sql`${tasks.updatedAt} desc`)
    .limit(200);

  // Every task goes through the same per-task rule as opening it, in the caller's active org
  // (owner-org members reach only tasks assigned to them; delegates through the live edge).
  // The tasks the caller's org collaborates from, for its own collaborations' rows.
  const parentIds = [...new Set(rows.filter((r) => r.parentTaskId && directionByTask.get(r.id) === "to_partner").map((r) => r.parentTaskId!))];
  const parents = new Map(
    (parentIds.length
      ? await db.select({ id: tasks.id, boardId: tasks.boardId, orgId: tasks.orgId }).from(tasks).where(inArray(tasks.id, parentIds))
      : []
    ).map((t) => [t.id, t])
  );
  const parentHref = (id: string | null) => {
    const parent = id ? parents.get(id) : undefined;
    if (!parent) return null;
    return parent.orgId === callerOrgId ? `/board/${parent.boardId}?task=${encodeURIComponent(parent.id)}` : delegatedBoardTaskHref(parent.boardId, parent.id);
  };

  const visible: PartnerTask[] = [];
  for (const r of rows) {
    const ctx = await getTaskRelationshipContext(db, r.id, userId, callerOrgId);
    if (!ctx?.canViewTask || ctx.callerOrgId !== callerOrgId) continue;
    visible.push({
      id: r.id,
      title: r.title,
      priority: r.priority,
      status: r.columnName ?? null,
      completed: r.completedAt != null,
      direction: directionByTask.get(r.id)!,
      boardId: r.boardId,
      ownBoard: r.taskOrgId === callerOrgId,
      boardLabel: r.taskOrgId === callerOrgId ? r.boardName ?? "Board" : DELEGATED_BOARD_LABEL,
      openHref: directionByTask.get(r.id) === "to_partner" ? parentHref(r.parentTaskId) : null,
      ended: endedTasks.has(r.id),
      isPartnershipBoard: r.boardKind === "collaboration",
    });
  }
  if (visible.length === 0) return null;

  const [partner] = await db
    .select({ id: organizations.id, name: organizations.name })
    .from(organizations)
    .where(eq(organizations.id, partnerOrgId))
    .limit(1);
  if (!partner) return null;

  return { partner: { id: partner.id, name: partner.name }, tasks: visible };
}

export type CollaborationPartner = {
  id: string;
  name: string;
  /** "upstream": the partner delegates tasks to the caller's org; "downstream": the reverse; or both. */
  relation: "upstream" | "downstream" | "both";
  taskCount: number;
  /**
   * Tasks this partner delegated to the caller's org, and the boards they sit on — so the
   * workspace dropdown can name the partner while one of them is open. Only ids the caller can
   * already open (they appear in its own links); for a deeper collaborator the board belongs to
   * an organization further up, but it is listed under the immediate partner, never named.
   */
  incomingTaskIds: string[];
  incomingBoardIds: string[];
  /** The caller's own partnership board with this partner (migration 0080), if any. */
  outgoingBoardIds?: string[];
};

/**
 * The active organization's immediate collaboration neighbours (Decision C), for the
 * Collaboration landing page: every organization on the other end of a live delegation edge
 * with the caller's org, kept only when the caller may open at least one task shared with it —
 * by the same rule as the partner view itself. No directory lookup, no task titles or people.
 */
export async function listCollaborationPartners(
  db: DbExecutor,
  args: { userId: string; callerOrgId: string | null | undefined }
): Promise<CollaborationPartner[] | null> {
  const { userId, callerOrgId } = args;
  if (!callerOrgId) return null;
  const [membership] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, callerOrgId),
        eq(memberships.userId, userId),
        eq(memberships.status, "active"),
        ne(memberships.role, "collaborator")
      )
    )
    .limit(1);
  if (!membership) return null;
  // Collaborators (the workspace menu's list of partners) are for owners and admins; members and
  // viewers reach the shared tasks assigned to them from their dashboard and notifications.
  if (membership.role !== "owner" && membership.role !== "admin") return [];

  const edges = await db
    .select({ by: taskDelegations.delegatedByOrgId, to: taskDelegations.delegatedToOrgId })
    .from(taskDelegations)
    .where(
      and(
        or(eq(taskDelegations.delegatedByOrgId, callerOrgId), eq(taskDelegations.delegatedToOrgId, callerOrgId)),
        or(
          and(eq(taskDelegations.status, "active"), liveDelegationEdgeCondition(taskDelegations.id)),
          acceptedCollaborationRecordCondition(taskDelegations.id)
        )
      )
    );
  const partnerIds = [...new Set(edges.map((e) => (e.by === callerOrgId ? e.to : e.by)))].filter((id) => id !== callerOrgId);

  const partners: CollaborationPartner[] = [];
  for (const partnerOrgId of partnerIds) {
    const view = await loadPartnerCollaboration(db, { userId, callerOrgId, partnerOrgId });
    if (!view) continue;
    const up = view.tasks.some((t) => t.direction === "from_partner");
    const down = view.tasks.some((t) => t.direction === "to_partner");
    partners.push({
      id: view.partner.id,
      name: view.partner.name,
      relation: up && down ? "both" : up ? "upstream" : "downstream",
      taskCount: view.tasks.length,
      incomingTaskIds: view.tasks.filter((t) => t.direction === "from_partner").map((t) => t.id),
      incomingBoardIds: [...new Set(view.tasks.filter((t) => t.direction === "from_partner" && !t.ownBoard).map((t) => t.boardId))],
      outgoingBoardIds: [...new Set(view.tasks.filter((t) => t.direction === "to_partner" && t.isPartnershipBoard).map((t) => t.boardId))],
    });
  }
  return partners.sort((a, b) => a.name.localeCompare(b.name));
}

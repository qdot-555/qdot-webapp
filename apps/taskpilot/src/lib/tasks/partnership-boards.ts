import { and, asc, desc, eq, isNull, or } from "drizzle-orm";
import { boards, columns, memberships, orgDelegationLinks, organizations, taskDelegations, tasks } from "@/db/schema";
import { canManageOrgCollaborators, type OrgMembershipRole } from "@/lib/auth/roles";
import type { DbExecutor } from "@/lib/clone/db-executor";
import type { ColumnDTO } from "@/components/board/board-types";
import { COLLABORATION_BOARD_KIND } from "@/lib/tasks/collaboration-service";
import { collaborationSplitHref } from "@/lib/tasks/collaboration-links";
import { isPartnerNameKnown } from "@/lib/tasks/delegation-service";
import { loadCollaborationCardSummaries } from "@/lib/tasks/collaboration-card-summary";
import type { ProjectedTaskCard } from "@/lib/tasks/delegated-board";

// Partnership boards (migration 0080): one collaboration board per owner → partner direction,
// holding every task the owner shares with that partner. The partner sees it as "Shared by
// <owner>" (lib/tasks/delegated-board.ts); the owner as "Shared with <partner>" (here).

export const partnershipBoardHref = (boardId: string) => `/collaborations/board/${boardId}`;

/** The board an owner shares with a partner, if they have one. */
export async function findPartnershipBoard(db: DbExecutor, params: { ownerOrgId: string; partnerOrgId: string }) {
  const [board] = await db
    .select({ id: boards.id })
    .from(boards)
    .where(
      and(
        eq(boards.kind, COLLABORATION_BOARD_KIND),
        eq(boards.orgId, params.ownerOrgId),
        eq(boards.collaborationPartnerOrgId, params.partnerOrgId)
      )
    )
    .limit(1);
  return board?.id ?? null;
}

/** The switch on a partnership board: the board each way between the two, and the list. */
export type PartnershipNav = {
  partnerOrgId: string;
  partnerName: string;
  /** "Shared with us": the partner's board for the caller. */
  incomingHref: string | null;
  /** "Shared by us": the caller's board for the partner. */
  outgoingHref: string | null;
  /** The collaborator's details in settings: owners and admins only (null for everyone else). */
  detailsHref: string | null;
  current: "incoming" | "outgoing";
};

export async function loadPartnershipNav(
  db: DbExecutor,
  params: {
    callerOrgId: string;
    partnerOrgId: string;
    partnerName: string;
    current: "incoming" | "outgoing";
    /** The viewer, to offer the collaborator's details to owners and admins. */
    userId?: string;
  }
): Promise<PartnershipNav> {
  const [incoming, outgoing, detailsHref] = await Promise.all([
    findPartnershipBoard(db, { ownerOrgId: params.partnerOrgId, partnerOrgId: params.callerOrgId }),
    findPartnershipBoard(db, { ownerOrgId: params.callerOrgId, partnerOrgId: params.partnerOrgId }),
    params.userId ? collaboratorDetailsHref(db, { userId: params.userId, callerOrgId: params.callerOrgId, partnerOrgId: params.partnerOrgId }) : null,
  ]);
  return {
    partnerOrgId: params.partnerOrgId,
    partnerName: params.partnerName,
    incomingHref: incoming ? partnershipBoardHref(incoming) : null,
    outgoingHref: outgoing ? partnershipBoardHref(outgoing) : null,
    detailsHref,
    current: params.current,
  };
}

/** Settings → Collaborators → this partner, for an owner or admin of the caller's organization. */
export async function collaboratorDetailsHref(
  db: DbExecutor,
  params: { userId: string; callerOrgId: string; partnerOrgId: string }
): Promise<string | null> {
  const [member] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.orgId, params.callerOrgId), eq(memberships.userId, params.userId), eq(memberships.status, "active")))
    .limit(1);
  if (!member || !canManageOrgCollaborators(member.role as OrgMembershipRole)) return null;
  const [link] = await db
    .select({ id: orgDelegationLinks.id })
    .from(orgDelegationLinks)
    .where(
      and(
        eq(orgDelegationLinks.status, "approved"),
        or(
          and(eq(orgDelegationLinks.sourceOrgId, params.callerOrgId), eq(orgDelegationLinks.targetOrgId, params.partnerOrgId)),
          and(eq(orgDelegationLinks.sourceOrgId, params.partnerOrgId), eq(orgDelegationLinks.targetOrgId, params.callerOrgId))
        )
      )
    )
    .limit(1);
  return link ? `/settings/team/collaborators/${link.id}` : null;
}

const STATE_LABEL: Record<string, string> = {
  on_hold: "On hold",
  pending: "Invited",
  declined: "Declined",
  revoked: "Stopped",
};

export type OwnerPartnershipBoard = {
  boardId: string;
  partnerOrgId: string;
  /** Hidden ("an invited organization") until an organization invited by email accepts. */
  partnerName: string;
  columns: ColumnDTO[];
  tasks: ProjectedTaskCard[];
  /** Each card opens next to its original (the split view), coming back here. */
  taskHrefs: Record<string, string>;
};

/**
 * The owner's view of a board it shares with a partner: every collaboration on it, running or
 * ended, marked with its state; each opens next to its original. Null unless the caller is a
 * member of the owner organization.
 */
export async function loadOwnerPartnershipBoard(
  db: DbExecutor,
  params: { userId: string; callerOrgId: string | null | undefined; boardId: string }
): Promise<OwnerPartnershipBoard | null> {
  if (!params.callerOrgId) return null;
  const [board] = await db
    .select({ id: boards.id, orgId: boards.orgId, kind: boards.kind, partnerOrgId: boards.collaborationPartnerOrgId })
    .from(boards)
    .where(eq(boards.id, params.boardId))
    .limit(1);
  if (!board || board.kind !== COLLABORATION_BOARD_KIND || board.orgId !== params.callerOrgId || !board.partnerOrgId) return null;
  const [member] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.orgId, params.callerOrgId), eq(memberships.userId, params.userId), eq(memberships.status, "active")))
    .limit(1);
  // The partnership as a whole (every task shared with the partner) is for owners and admins.
  if (!member || !canManageOrgCollaborators(member.role as OrgMembershipRole)) return null;

  const rows = await db
    .select({
      id: tasks.id,
      title: tasks.title,
      description: tasks.description,
      priority: tasks.priority,
      columnId: tasks.columnId,
      position: tasks.position,
      dueDate: tasks.dueDate,
      completedAt: tasks.completedAt,
      parentTaskId: tasks.parentTaskId,
      status: taskDelegations.status,
    })
    .from(tasks)
    .innerJoin(taskDelegations, and(eq(taskDelegations.taskId, tasks.id), isNull(taskDelegations.parentDelegationId)))
    .where(eq(tasks.boardId, params.boardId))
    .orderBy(asc(tasks.position), desc(taskDelegations.createdAt));

  const [partner] = await db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, board.partnerOrgId)).limit(1);
  // An organization invited by email is named only once it accepted something here.
  const known =
    rows.some((r) => r.status === "active" || r.status === "revoked") ||
    (await isPartnerNameKnown(db, params.callerOrgId, board.partnerOrgId));
  const partnerName = known ? partner?.name ?? "Partner" : "an invited organization";

  const columnRows = await db
    .select({ id: columns.id, name: columns.name, position: columns.position, columnKind: columns.columnKind })
    .from(columns)
    .where(eq(columns.boardId, params.boardId))
    .orderBy(asc(columns.position));

  const seen = new Set<string>();
  const cards: ProjectedTaskCard[] = [];
  const taskHrefs: Record<string, string> = {};
  for (const r of rows) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    cards.push({
      id: r.id,
      title: r.title,
      description: r.description ?? null,
      priority: (r.priority as ProjectedTaskCard["priority"]) || "medium",
      columnId: r.columnId,
      position: r.position ?? 0,
      dueDate: r.dueDate ? r.dueDate.toISOString() : null,
      completedAt: r.completedAt ? r.completedAt.toISOString() : null,
      assignees: [],
      upstreamName: null,
      stateLabel: STATE_LABEL[r.status] ?? null,
    });
    if (r.parentTaskId) {
      taskHrefs[r.id] = `${collaborationSplitHref(r.parentTaskId, r.id)}&back=${encodeURIComponent(partnershipBoardHref(params.boardId))}`;
    }
  }
  const summaries = await loadCollaborationCardSummaries(db, { taskIds: cards.map((c) => c.id), viewerOrgId: params.callerOrgId });
  for (const card of cards) card.collaborationSummary = summaries.get(card.id) ?? null;

  return {
    boardId: params.boardId,
    partnerOrgId: board.partnerOrgId,
    partnerName,
    columns: columnRows.map((c) => ({ ...c, quickAddEnabled: false })),
    tasks: cards,
    taskHrefs,
  };
}

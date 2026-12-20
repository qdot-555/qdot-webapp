import { and, eq, inArray, isNull, notInArray } from "drizzle-orm";
import {
  customers,
  memberships,
  profiles,
  taskAssignees,
  taskConversationMessages,
  taskCustomers,
  taskDelegations,
  tasks,
} from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";
import { canViewAllTasks, type OrgMembershipRole } from "@/lib/auth/roles";
import { getTaskRelationshipContext } from "@/lib/tasks/task-access";
import { isLikelyHtml } from "@/lib/richtext/serialize";
import { parseMentionsFromHtml } from "@/lib/mentions/html";
import { uniqueMentions } from "@/lib/mentions/token";
import type { ResolvedMention } from "@/lib/mentions/server";
import { loadMessageAttributions } from "./attribution";
import { loadNeighborContacts, loadTaskNeighbors } from "./neighbors";
import {
  audienceOptionsForSeat,
  authorSeatFromViewer,
  isMessageVisibleTo,
  normalizeAudience,
  seatAllows,
  seatFromAttribution,
  type StoredAttribution,
  type AudienceOption,
  type AudienceTaskContext,
  type AuthorSeat,
  type PolicyMessage,
  type ViewerSeat,
} from "./audience-policy";

/**
 * Server side of the conversation audience policy (see audience-policy.ts): resolves the viewer's
 * seat now and every author's seats on the task from the database, never from the client.
 */

type Node = {
  id: string;
  taskId: string;
  delegatedByOrgId: string;
  delegatedToOrgId: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  revokedAt: Date | null;
};

const MANAGER_ROLES = new Set(["owner", "admin"]);

/** The viewer's seat on a task now, or null when they may not read its conversation. */
export async function resolveViewerSeat(db: DbExecutor, taskId: string, userId: string): Promise<ViewerSeat | null> {
  const rel = await getTaskRelationshipContext(db, taskId, userId);
  if (rel?.canViewTask) {
    if (rel.relationship === "OWNER") {
      return rel.callerOrgRole === "collaborator"
        ? { kind: "legacy", userId, orgId: rel.taskOwnerOrgId }
        : { kind: "owner", userId, orgId: rel.taskOwnerOrgId };
    }
    if ((rel.relationship === "DIRECT_DELEGATE" || rel.relationship === "DOWNSTREAM_DELEGATE") && rel.delegationId && rel.callerOrgId) {
      const [edge] = await db
        .select({ delegatedByOrgId: taskDelegations.delegatedByOrgId })
        .from(taskDelegations)
        .where(eq(taskDelegations.id, rel.delegationId))
        .limit(1);
      if (!edge) return null;
      let assignedOrManager = MANAGER_ROLES.has(String(rel.callerOrgRole ?? ""));
      if (!assignedOrManager) {
        const [row] = await db
          .select({ userId: taskAssignees.userId })
          .from(taskAssignees)
          .where(and(eq(taskAssignees.taskId, taskId), eq(taskAssignees.userId, userId)))
          .limit(1);
        assignedOrManager = Boolean(row);
      }
      return {
        kind: "delegate",
        userId,
        orgId: rel.callerOrgId,
        parentOrgId: edge.delegatedByOrgId,
        assignedOrManager,
        delegationId: rel.delegationId,
      };
    }
    return null;
  }
  // Organization relationships that deny access (revoked, pending, unassigned…) are final.
  if (rel && rel.relationship !== "UNRELATED_ORGANIZATION") return null;
  const [task] = await db.select({ orgId: tasks.orgId }).from(tasks).where(eq(tasks.id, taskId)).limit(1);
  if (!task?.orgId) return null;
  const [cust] = await db
    .select({ id: customers.id })
    .from(taskCustomers)
    .innerJoin(customers, eq(customers.id, taskCustomers.customerId))
    .where(and(eq(taskCustomers.taskId, taskId), eq(customers.userId, userId), isNull(customers.removedAt)))
    .limit(1);
  return cust ? { kind: "customer", userId, ownerOrgId: task.orgId } : null;
}

/**
 * Every seat each author held on each task: owner-org membership (staff or legacy collaborator),
 * each delegation edge to an org they belong to (dated by the edge), and task customer links.
 */
export async function loadAuthorSeats(
  db: DbExecutor,
  taskIds: string[],
  authorIds: string[]
): Promise<Map<string, Map<string, AuthorSeat[]>>> {
  const out = new Map<string, Map<string, AuthorSeat[]>>();
  if (taskIds.length === 0 || authorIds.length === 0) return out;

  const [taskRows, nodes, memberRows, customerRows] = await Promise.all([
    db.select({ id: tasks.id, orgId: tasks.orgId }).from(tasks).where(inArray(tasks.id, taskIds)),
    db
      .select({
        id: taskDelegations.id,
        taskId: taskDelegations.taskId,
        delegatedByOrgId: taskDelegations.delegatedByOrgId,
        delegatedToOrgId: taskDelegations.delegatedToOrgId,
        status: taskDelegations.status,
        createdAt: taskDelegations.createdAt,
        updatedAt: taskDelegations.updatedAt,
        revokedAt: taskDelegations.revokedAt,
      })
      .from(taskDelegations)
      .where(inArray(taskDelegations.taskId, taskIds)) as Promise<Node[]>,
    db
      .select({ userId: memberships.userId, orgId: memberships.orgId, role: memberships.role })
      .from(memberships)
      .where(inArray(memberships.userId, authorIds)),
    db
      .select({ taskId: taskCustomers.taskId, userId: customers.userId })
      .from(taskCustomers)
      .innerJoin(customers, eq(customers.id, taskCustomers.customerId))
      .where(and(inArray(taskCustomers.taskId, taskIds), inArray(customers.userId, authorIds))),
  ]);

  const nodesByTask = new Map<string, Node[]>();
  for (const n of nodes) nodesByTask.set(n.taskId, [...(nodesByTask.get(n.taskId) ?? []), n]);
  const membershipsByUser = new Map<string, Array<{ orgId: string; role: string }>>();
  for (const m of memberRows) membershipsByUser.set(m.userId, [...(membershipsByUser.get(m.userId) ?? []), m]);

  for (const task of taskRows) {
    if (!task.orgId) continue;
    const byAuthor = new Map<string, AuthorSeat[]>();
    for (const authorId of authorIds) {
      const seats: AuthorSeat[] = [];
      for (const m of membershipsByUser.get(authorId) ?? []) {
        if (m.orgId === task.orgId) {
          seats.push(m.role === "collaborator" ? { kind: "legacy", orgId: task.orgId, userId: authorId } : { kind: "owner", orgId: task.orgId });
          continue;
        }
        for (const n of nodesByTask.get(task.id) ?? []) {
          if (n.delegatedToOrgId !== m.orgId || n.status === "declined") continue;
          const until = n.revokedAt ?? (n.status === "revoked" ? n.updatedAt : null);
          seats.push({ kind: "delegate", orgId: m.orgId, parentOrgId: n.delegatedByOrgId, from: n.createdAt, until });
        }
      }
      if (customerRows.some((c) => c.taskId === task.id && c.userId === authorId)) {
        seats.push({ kind: "customer", ownerOrgId: task.orgId });
      }
      byAuthor.set(authorId, seats);
    }
    out.set(task.id, byAuthor);
  }
  return out;
}

/**
 * Everything needed to place the authors of some tasks' messages: the seat recorded on each
 * attributed message (migration 0075), and for legacy messages the inferred, dated seats.
 */
export type SeatBook = {
  ownerOrgByTask: Map<string, string>;
  edgesById: Map<string, { id: string; taskId: string; delegatedToOrgId: string; delegatedByOrgId: string }>;
  inferred: Map<string, Map<string, AuthorSeat[]>>;
  attributions: Map<string, StoredAttribution>;
};

export async function loadSeatBook(
  db: DbExecutor,
  args: { taskIds: string[]; authorIds: string[]; messageIds?: string[] }
): Promise<SeatBook> {
  const taskIds = [...new Set(args.taskIds)];
  const [taskRows, edges, inferred, attributions] = await Promise.all([
    taskIds.length ? db.select({ id: tasks.id, orgId: tasks.orgId }).from(tasks).where(inArray(tasks.id, taskIds)) : [],
    taskIds.length
      ? db
          .select({
            id: taskDelegations.id,
            taskId: taskDelegations.taskId,
            delegatedToOrgId: taskDelegations.delegatedToOrgId,
            delegatedByOrgId: taskDelegations.delegatedByOrgId,
          })
          .from(taskDelegations)
          .where(inArray(taskDelegations.taskId, taskIds))
      : [],
    loadAuthorSeats(db, taskIds, [...new Set(args.authorIds)]),
    loadMessageAttributions(db, { taskIds, messageIds: args.messageIds }),
  ]);
  return {
    ownerOrgByTask: new Map(taskRows.filter((t) => t.orgId).map((t) => [t.id, t.orgId!])),
    edgesById: new Map(edges.map((e) => [e.id, e])),
    inferred,
    attributions,
  };
}

/**
 * The author seats a message is judged by. An attributed message has exactly the recorded seat
 * (or none, if the record does not fit the task: fail closed); a legacy message has the
 * inferred seats, filtered by date in isMessageVisibleTo.
 */
export function seatsForMessage(book: SeatBook, taskId: string, message: { id?: string; authorUserId: string }): AuthorSeat[] {
  const attribution = message.id ? book.attributions.get(message.id) : undefined;
  if (attribution) {
    const ownerOrgId = book.ownerOrgByTask.get(taskId);
    if (!ownerOrgId) return [];
    const edge = attribution.authorDelegationId ? book.edgesById.get(attribution.authorDelegationId) : null;
    const seat = seatFromAttribution(attribution, {
      ownerOrgId,
      authorUserId: message.authorUserId,
      edge: edge && edge.taskId === taskId ? edge : null,
    });
    return seat ? [seat] : [];
  }
  return book.inferred.get(taskId)?.get(message.authorUserId) ?? [];
}

/** A viewer's resolved conversation policy on one task. */
export type ConversationAudienceContext = {
  taskId: string;
  viewer: ViewerSeat;
  audienceOptions: AudienceOption[];
  /** What the task has (decides which audiences the viewer may write to). */
  taskContext: AudienceTaskContext;
  seatsByAuthor: Map<string, AuthorSeat[]>;
  isVisible: (message: PolicyMessage) => boolean;
};

/** What the task has, for the composer's options (see audienceOptionsForSeat). */
export async function loadAudienceTaskContext(db: DbExecutor, taskId: string, viewer: ViewerSeat): Promise<AudienceTaskContext> {
  const [task] = await db.select({ parentTaskId: tasks.parentTaskId }).from(tasks).where(eq(tasks.id, taskId)).limit(1);
  const isCollaborationTask = Boolean(task?.parentTaskId);
  if (isCollaborationTask || viewer.kind === "customer") return { isCollaborationTask, hasCustomer: false, hasCollaborators: false };
  const [customer] = await db
    .select({ id: taskCustomers.customerId })
    .from(taskCustomers)
    .innerJoin(customers, eq(customers.id, taskCustomers.customerId))
    .where(and(eq(taskCustomers.taskId, taskId), isNull(customers.removedAt)))
    .limit(1);
  const [edge] = await db
    .select({ id: taskDelegations.id })
    .from(taskDelegations)
    .where(
      and(
        eq(taskDelegations.taskId, taskId),
        eq(taskDelegations.delegatedByOrgId, viewer.orgId),
        notInArray(taskDelegations.status, ["declined", "revoked"])
      )
    )
    .limit(1);
  let hasCollaborators = Boolean(edge);
  if (!hasCollaborators && viewer.kind === "owner") {
    const [legacy] = await db
      .select({ id: memberships.id })
      .from(memberships)
      .where(and(eq(memberships.orgId, viewer.orgId), eq(memberships.role, "collaborator"), eq(memberships.status, "active")))
      .limit(1);
    hasCollaborators = Boolean(legacy);
  }
  return { isCollaborationTask, hasCustomer: Boolean(customer), hasCollaborators };
}

export async function resolveConversationAudience(
  db: DbExecutor,
  taskId: string,
  userId: string
): Promise<ConversationAudienceContext | null> {
  const viewer = await resolveViewerSeat(db, taskId, userId);
  if (!viewer) return null;
  const authorRows = await db
    .select({ authorUserId: taskConversationMessages.authorUserId })
    .from(taskConversationMessages)
    .where(eq(taskConversationMessages.taskId, taskId))
    .groupBy(taskConversationMessages.authorUserId);
  const book = await loadSeatBook(db, { taskIds: [taskId], authorIds: authorRows.map((r) => r.authorUserId) });
  const seatsByAuthor = book.inferred.get(taskId) ?? new Map<string, AuthorSeat[]>();
  const taskContext = await loadAudienceTaskContext(db, taskId, viewer);
  return {
    taskId,
    viewer,
    audienceOptions: audienceOptionsForSeat(viewer, taskContext),
    taskContext,
    seatsByAuthor,
    isVisible: (message) => isMessageVisibleTo(viewer, message, seatsForMessage(book, taskId, message)),
  };
}

/** Whether `recipientUserId` may read a message `sender` is writing now with this audience. */
export async function canRecipientRead(
  db: DbExecutor,
  taskId: string,
  sender: ViewerSeat,
  recipientUserId: string,
  message: { targetAudience?: string | null; targetUserId?: string | null }
): Promise<boolean> {
  if (recipientUserId === sender.userId) return true;
  const recipient = await resolveViewerSeat(db, taskId, recipientUserId);
  if (!recipient) return false;
  return isMessageVisibleTo(recipient, { authorUserId: sender.userId, ...message }, [authorSeatFromViewer(sender)]);
}

/** The audience a mention is checked against: a conversation audience, or the shared description. */
export type MentionScope = { kind: "conversation"; audience: string | null | undefined } | { kind: "description" };

export type MentionCandidates = {
  memberIds: Set<string>;
  customers: Map<string, string | null>;
  /** People of a neighbour organization (its owner or collaborator), with that org's name. */
  memberOrgNames?: Map<string, string>;
};

/**
 * People the sender may discover and mention on a task for one audience: only people of the
 * sender's own organization who would read the message, plus the task's customers for owner
 * staff when the customer would read it. Another organization's people are never suggested.
 */
export async function loadMentionCandidates(
  db: DbExecutor,
  taskId: string,
  sender: ViewerSeat,
  scope: MentionScope
): Promise<MentionCandidates> {
  const memberIds = new Set<string>();
  const customerMap = new Map<string, string | null>();
  const authorSeat = authorSeatFromViewer(sender);
  const audience = scope.kind === "description" ? null : normalizeAudience(scope.audience);
  const reads = (seat: ViewerSeat) => audience === null || seatAllows(authorSeat, audience, seat);

  if (sender.kind === "owner" || sender.kind === "legacy") {
    const rows = await db
      .select({ userId: memberships.userId, role: memberships.role })
      .from(memberships)
      .where(and(eq(memberships.orgId, sender.orgId), eq(memberships.status, "active")));
    const assigned = new Set(
      (await db.select({ userId: taskAssignees.userId }).from(taskAssignees).where(eq(taskAssignees.taskId, taskId))).map(
        (r) => r.userId
      )
    );
    for (const r of rows) {
      if (r.userId === sender.userId) continue;
      const role = r.role as OrgMembershipRole;
      if (!canViewAllTasks(role) && !assigned.has(r.userId)) continue;
      const seat: ViewerSeat =
        role === "collaborator" ? { kind: "legacy", userId: r.userId, orgId: sender.orgId } : { kind: "owner", userId: r.userId, orgId: sender.orgId };
      if (reads(seat)) memberIds.add(r.userId);
    }
  } else if (sender.kind === "delegate") {
    const rows = await db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(and(eq(memberships.orgId, sender.orgId), eq(memberships.status, "active")));
    for (const r of rows) {
      if (r.userId === sender.userId) continue;
      const seat: ViewerSeat = { kind: "delegate", userId: r.userId, orgId: sender.orgId, parentOrgId: sender.parentOrgId, assignedOrManager: true };
      if (reads(seat)) memberIds.add(r.userId);
    }
  }

  // Conversations only: the contacts of the organizations directly linked on this task — the one
  // that delegated it (its assignees, else its owners/admins) and the ones it was delegated to —
  // when they would read this audience. Never siblings or organizations further away; never in
  // the task description, which every organization on the task reads.
  const memberOrgNames = new Map<string, string>();
  if (audience !== null && (sender.kind === "owner" || sender.kind === "delegate")) {
    const { neighbors } = await loadTaskNeighbors(db, taskId, sender);
    for (const n of neighbors) {
      for (const userId of await loadNeighborContacts(db, taskId, n)) {
        if (userId === sender.userId || memberIds.has(userId)) continue;
        const seat: ViewerSeat =
          n.seat.kind === "owner"
            ? { kind: "owner", userId, orgId: n.seat.orgId }
            : { kind: "delegate", userId, orgId: n.seat.orgId, parentOrgId: n.seat.parentOrgId, assignedOrManager: true };
        if (!seatAllows(authorSeat, audience, seat)) continue;
        memberIds.add(userId);
        memberOrgNames.set(userId, n.orgName);
      }
    }
  }

  const customerReads =
    sender.kind === "owner" && (audience === null || seatAllows(authorSeat, audience, { kind: "customer", userId: "", ownerOrgId: sender.orgId }));
  if (customerReads) {
    const rows = await db
      .select({ id: customers.id, userId: customers.userId })
      .from(taskCustomers)
      .innerJoin(customers, eq(customers.id, taskCustomers.customerId))
      .where(and(eq(taskCustomers.taskId, taskId), eq(customers.isActive, true), isNull(customers.removedAt)));
    for (const r of rows) customerMap.set(r.id, r.userId ?? null);
  }
  return { memberIds, customers: customerMap, memberOrgNames };
}

/** Mention search results for the picker, limited to the candidates. */
export async function searchMentionCandidates(
  db: DbExecutor,
  candidates: MentionCandidates,
  query: { q: string; limit: number; types: Set<string> }
) {
  const q = query.q.trim().toLowerCase();
  let members: Array<{ id: string; displayName: string; email: string; avatarUrl: string | null; organizationName?: string }> = [];
  if (query.types.has("member") && candidates.memberIds.size > 0) {
    const rows = await db
      .select({ userId: profiles.userId, displayName: profiles.displayName, email: profiles.email, avatarUrl: profiles.avatarUrl })
      .from(profiles)
      .where(inArray(profiles.userId, [...candidates.memberIds]));
    members = rows
      .map((r) => {
        const organizationName = candidates.memberOrgNames?.get(r.userId);
        // Another organization's people are shown with their organization, never their email.
        return organizationName
          ? { id: r.userId, displayName: r.displayName ?? "Member", email: "", avatarUrl: r.avatarUrl ?? null, organizationName }
          : { id: r.userId, displayName: r.displayName ?? r.email ?? "Unknown", email: r.email ?? "", avatarUrl: r.avatarUrl ?? null };
      })
      .filter((m) => !q || m.displayName.toLowerCase().includes(q) || m.email.toLowerCase().includes(q) || (m.organizationName ?? "").toLowerCase().includes(q))
      .sort((a, b) => a.displayName.localeCompare(b.displayName))
      .slice(0, query.limit);
  }
  let customerResults: Array<{ id: string; customerName: string; companyName: string | null; email: string; hasPortalAccess: boolean }> = [];
  if (query.types.has("customer") && candidates.customers.size > 0) {
    const rows = await db
      .select({ id: customers.id, customerName: customers.customerName, companyName: customers.companyName, email: customers.email, userId: customers.userId })
      .from(customers)
      .where(inArray(customers.id, [...candidates.customers.keys()]));
    customerResults = rows
      .filter(
        (r) =>
          !q ||
          r.customerName.toLowerCase().includes(q) ||
          (r.companyName ?? "").toLowerCase().includes(q) ||
          (r.email ?? "").toLowerCase().includes(q)
      )
      .sort((a, b) => a.customerName.localeCompare(b.customerName))
      .slice(0, query.limit)
      .map((r) => ({ id: r.id, customerName: r.customerName, companyName: r.companyName ?? null, email: r.email ?? "", hasPortalAccess: Boolean(r.userId) }));
  }
  return { members, customers: customerResults };
}

/**
 * Resolves the mentions in a message body against the candidates. Any mention outside them
 * (another organization's person, a customer who would not read it, a forged id) rejects the
 * whole message: client-supplied ids are never trusted.
 */
export function resolveMentionsAgainstCandidates(
  body: string | null | undefined,
  candidates: MentionCandidates
): { ok: true; resolved: ResolvedMention[] } | { ok: false; error: string } {
  const parsed = isLikelyHtml(body) ? parseMentionsFromHtml(body) : uniqueMentions(body);
  const resolved: ResolvedMention[] = [];
  for (const m of parsed) {
    if (m.type === "member" && candidates.memberIds.has(m.id)) resolved.push({ ...m, recipientUserId: m.id });
    else if (m.type === "customer" && candidates.customers.has(m.id)) resolved.push({ ...m, recipientUserId: candidates.customers.get(m.id) ?? null });
    else return { ok: false, error: "A mentioned person can't see messages sent to this audience" };
  }
  return { ok: true, resolved };
}

/**
 * Conversation message counts per task as this viewer would see them (board cards). A member of a
 * task's own organization counts from that seat (the board lists only tasks they may open); anyone
 * else from their resolved seat on each task, and a task they hold no seat on counts nothing.
 */
export async function countVisibleConversationMessages(
  db: DbExecutor,
  args: { userId: string; taskIds: string[] }
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (args.taskIds.length === 0) return counts;
  const rows = await db
    .select({
      id: taskConversationMessages.id,
      taskId: taskConversationMessages.taskId,
      authorUserId: taskConversationMessages.authorUserId,
      targetAudience: taskConversationMessages.targetAudience,
      targetUserId: taskConversationMessages.targetUserId,
      createdAt: taskConversationMessages.createdAt,
    })
    .from(taskConversationMessages)
    .where(inArray(taskConversationMessages.taskId, args.taskIds));
  if (rows.length === 0) return counts;
  const taskIds = [...new Set(rows.map((r) => r.taskId))];
  const [taskRows, ownRoles] = await Promise.all([
    db.select({ id: tasks.id, orgId: tasks.orgId }).from(tasks).where(inArray(tasks.id, taskIds)),
    db
      .select({ orgId: memberships.orgId, role: memberships.role })
      .from(memberships)
      .where(and(eq(memberships.userId, args.userId), eq(memberships.status, "active"))),
  ]);
  const roleByOrg = new Map(ownRoles.map((m) => [m.orgId, m.role]));
  const viewers = new Map<string, ViewerSeat | null>();
  for (const t of taskRows) {
    const role = t.orgId ? roleByOrg.get(t.orgId) : undefined;
    if (t.orgId && role) {
      viewers.set(
        t.id,
        role === "collaborator" ? { kind: "legacy", userId: args.userId, orgId: t.orgId } : { kind: "owner", userId: args.userId, orgId: t.orgId }
      );
    } else if (t.orgId) {
      viewers.set(t.id, await resolveViewerSeat(db, t.id, args.userId));
    }
  }
  const book = await loadSeatBook(db, { taskIds, authorIds: rows.map((r) => r.authorUserId) });
  for (const r of rows) {
    const viewer = viewers.get(r.taskId);
    const ok = viewer === undefined ? true : viewer !== null && isMessageVisibleTo(viewer, r, seatsForMessage(book, r.taskId, r));
    if (ok) counts.set(r.taskId, (counts.get(r.taskId) ?? 0) + 1);
  }
  return counts;
}

/**
 * Of these conversation messages, the ones the task's own staff may read: only their attachments
 * belong in the owner organization's File Explorer.
 */
export async function ownerStaffVisibleMessageIds(db: DbExecutor, taskId: string, messageIds?: string[]): Promise<Set<string>> {
  const [task] = await db.select({ orgId: tasks.orgId }).from(tasks).where(eq(tasks.id, taskId)).limit(1);
  const rows = await db
    .select({
      id: taskConversationMessages.id,
      authorUserId: taskConversationMessages.authorUserId,
      targetAudience: taskConversationMessages.targetAudience,
      targetUserId: taskConversationMessages.targetUserId,
      createdAt: taskConversationMessages.createdAt,
    })
    .from(taskConversationMessages)
    .where(
      messageIds
        ? and(eq(taskConversationMessages.taskId, taskId), inArray(taskConversationMessages.id, messageIds.length ? messageIds : ["00000000-0000-0000-0000-000000000000"]))
        : eq(taskConversationMessages.taskId, taskId)
    );
  if (!task?.orgId) return new Set(rows.map((r) => r.id)); // no org: no tree, no tenants to separate
  const book = await loadSeatBook(db, { taskIds: [taskId], authorIds: rows.map((r) => r.authorUserId), messageIds: rows.map((r) => r.id) });
  // A staff seat that is not any author: the message is judged by its audience, not by authorship.
  const staff: ViewerSeat = { kind: "owner", userId: "00000000-0000-0000-0000-000000000000", orgId: task.orgId };
  return new Set(
    rows.filter((r) => !r.targetUserId && isMessageVisibleTo(staff, r, seatsForMessage(book, taskId, r))).map((r) => r.id)
  );
}

/**
 * Whether the caller may read one message of a task (and so its attachments and edit history).
 * Unknown ids, ids of another task and hidden messages all answer false, indistinguishably.
 */
export async function canUserReadMessage(
  db: DbExecutor,
  args: { taskId: string; userId: string; messageId: string; taskOrgId: string | null }
): Promise<boolean> {
  const [row] = await db
    .select({
      authorUserId: taskConversationMessages.authorUserId,
      targetAudience: taskConversationMessages.targetAudience,
      targetUserId: taskConversationMessages.targetUserId,
      createdAt: taskConversationMessages.createdAt,
    })
    .from(taskConversationMessages)
    .where(and(eq(taskConversationMessages.id, args.messageId), eq(taskConversationMessages.taskId, args.taskId)))
    .limit(1);
  if (!row) return false;
  if (!args.taskOrgId) return true; // tasks without an organization have no tenants to separate
  const viewer = await resolveViewerSeat(db, args.taskId, args.userId);
  if (!viewer) return false;
  const book = await loadSeatBook(db, { taskIds: [args.taskId], authorIds: [row.authorUserId], messageIds: [args.messageId] });
  return isMessageVisibleTo(viewer, row, seatsForMessage(book, args.taskId, { id: args.messageId, authorUserId: row.authorUserId }));
}

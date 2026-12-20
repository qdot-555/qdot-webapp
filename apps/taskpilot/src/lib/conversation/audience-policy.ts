import { computeAllowedAudienceOptions, type AudienceOption, type ConversationAudience } from "./boundaries";

/**
 * Conversation audience policy over the canonical delegation tree (pure, no I/O).
 *
 * Every person on a task holds a seat:
 * - `owner`: staff of the task's organization (any role but the legacy collaborator role);
 * - `legacy`: a legacy collaborator-role member of the task's organization — a branch of its own
 *   directly under the owner organization;
 * - `delegate`: a member of an organization the task was delegated to (one edge of the tree);
 * - `customer`: a portal user linked to one of the task's customers.
 *
 * A message is evaluated against its author's seat when it was written and the viewer's seat now.
 * Only immediate neighbours ever meet: an organization talks to its own people, the organization
 * that delegated to it ("project lead") and the organizations it delegated to ("collaborators").
 * Sibling branches, deeper hops and upstream ancestors beyond the parent never see each other's
 * messages, and only the owner organization talks to customers.
 *
 * Stored audience values and the options that write them:
 * | value      | owner staff option                | collaborator option        |
 * |------------|-----------------------------------|----------------------------|
 * | all / null | Everyone in Conversation          | Everyone in Conversation   |
 * | internal   | Internal Team & Collaborators     | — (own organization only)  |
 * | customer   | Customer Channel                  | — (own organization only)  |
 * | downstream | To Collaborators                  | To Assigned Collaborators  |
 * | upstream   | — (own organization only)         | To Project Lead            |
 * | direct     | one recipient, inside the "all" boundary                       |
 *
 * A mention never widens the audience: mentions are validated against it instead.
 */

export type { ConversationAudience, AudienceOption };

export type ViewerSeat =
  | { kind: "owner"; userId: string; orgId: string }
  | { kind: "legacy"; userId: string; orgId: string }
  | {
      kind: "delegate";
      userId: string;
      orgId: string;
      /** The org that delegated to the viewer's org on this task. */
      parentOrgId: string;
      /** Assigned to the task in its own org, or an owner/admin of it. */
      assignedOrManager: boolean;
      /** The live delegation edge the viewer's org holds (recorded as authorship when they write). */
      delegationId?: string;
    }
  | { kind: "customer"; userId: string; ownerOrgId: string };

/** The author's seat, with the period it applied to. */
export type AuthorSeat = (
  | { kind: "owner"; orgId: string }
  | { kind: "legacy"; orgId: string; userId: string }
  | { kind: "delegate"; orgId: string; parentOrgId: string }
  | { kind: "customer"; ownerOrgId: string }
) & { from?: Date | null; until?: Date | null };

export type PolicyMessage = {
  id?: string;
  authorUserId: string;
  targetAudience?: string | null;
  targetUserId?: string | null;
  createdAt?: Date | string | null;
};

const KNOWN: ReadonlySet<string> = new Set(["all", "upstream", "downstream", "internal", "customer", "direct"]);

export function normalizeAudience(value: string | null | undefined): ConversationAudience {
  if (!value) return "all";
  return (KNOWN.has(value) ? value : "internal-unknown") as ConversationAudience;
}

function sameOrg(author: AuthorSeat, viewer: ViewerSeat): boolean {
  if (author.kind === "owner") return viewer.kind === "owner" && viewer.orgId === author.orgId;
  if (author.kind === "delegate") return viewer.kind === "delegate" && viewer.orgId === author.orgId;
  return false;
}

/** The viewer's org delegated the task to the author's org (or is the owner above a legacy collaborator). */
function viewerIsParent(author: AuthorSeat, viewer: ViewerSeat): boolean {
  if (author.kind === "legacy") return viewer.kind === "owner" && viewer.orgId === author.orgId;
  if (author.kind !== "delegate") return false;
  if (viewer.kind === "owner") return viewer.orgId === author.parentOrgId;
  return viewer.kind === "delegate" && viewer.orgId === author.parentOrgId;
}

/** The author's org delegated the task to the viewer's org. */
function viewerIsChild(author: AuthorSeat, viewer: ViewerSeat): boolean {
  if (author.kind === "owner") {
    if (viewer.kind === "legacy") return viewer.orgId === author.orgId;
    return viewer.kind === "delegate" && viewer.parentOrgId === author.orgId;
  }
  if (author.kind === "delegate") return viewer.kind === "delegate" && viewer.parentOrgId === author.orgId;
  return false;
}

/** "Assigned collaborators": a legacy collaborator (assigned by definition), or a delegate assignee/manager. */
function isAssignedCollaborator(viewer: ViewerSeat): boolean {
  return viewer.kind === "legacy" || (viewer.kind === "delegate" && viewer.assignedOrManager);
}

function isTaskCustomer(author: AuthorSeat, viewer: ViewerSeat): boolean {
  const ownerOrgId = author.kind === "customer" ? author.ownerOrgId : author.orgId;
  return viewer.kind === "customer" && viewer.ownerOrgId === ownerOrgId;
}

/** Whether a viewer (not the author) may read a message written from one author seat. */
export function seatAllows(author: AuthorSeat, audience: ConversationAudience, viewer: ViewerSeat): boolean {
  switch (author.kind) {
    case "owner":
      switch (audience) {
        case "all":
          return sameOrg(author, viewer) || viewerIsChild(author, viewer) || isTaskCustomer(author, viewer);
        case "internal":
          return sameOrg(author, viewer) || viewerIsChild(author, viewer);
        case "customer":
          return sameOrg(author, viewer) || isTaskCustomer(author, viewer);
        case "downstream":
          return sameOrg(author, viewer) || (viewerIsChild(author, viewer) && isAssignedCollaborator(viewer));
        default:
          return sameOrg(author, viewer);
      }
    case "delegate":
      switch (audience) {
        case "all":
          return sameOrg(author, viewer) || viewerIsParent(author, viewer) || viewerIsChild(author, viewer);
        case "upstream":
          return viewerIsParent(author, viewer);
        case "downstream":
          return viewerIsChild(author, viewer) && isAssignedCollaborator(viewer);
        default:
          return sameOrg(author, viewer);
      }
    case "legacy":
      return (audience === "all" || audience === "upstream") && viewerIsParent(author, viewer);
    case "customer": {
      const ownerStaff = viewer.kind === "owner" && viewer.orgId === author.ownerOrgId;
      if (audience === "all" || audience === "customer") return ownerStaff || isTaskCustomer(author, viewer);
      return ownerStaff;
    }
  }
}

function toTime(d: Date | string | null | undefined): number | null {
  if (d == null) return null;
  const t = new Date(d).getTime();
  return Number.isNaN(t) ? null : t;
}

/** Author seats in force when the message was written (undated messages: every seat). */
export function seatsAt(seats: readonly AuthorSeat[], createdAt: Date | string | null | undefined): AuthorSeat[] {
  const at = toTime(createdAt);
  if (at == null) return [...seats];
  return seats.filter((s) => {
    const from = toTime(s.from);
    const until = toTime(s.until);
    return (from == null || from <= at) && (until == null || at <= until);
  });
}

/**
 * Whether `viewer` may read `message`. The author always reads their own message. Otherwise the
 * author's seat at the time decides; when the author could have written from more than one seat
 * (a person in two organizations on the task), every such seat must allow it, and an author with
 * no known seat (for example, removed from their organization) is shown to no one else.
 */
export function isMessageVisibleTo(
  viewer: ViewerSeat,
  message: PolicyMessage,
  authorSeats: readonly AuthorSeat[]
): boolean {
  if (message.authorUserId === viewer.userId) return true;
  const seats = seatsAt(authorSeats, message.createdAt);
  if (seats.length === 0) return false;
  const audience = normalizeAudience(message.targetAudience);
  if (message.targetUserId || audience === "direct") {
    if (!message.targetUserId || message.targetUserId !== viewer.userId) return false;
    return seats.every((s) => seatAllows(s, "all", viewer));
  }
  return seats.every((s) => seatAllows(s, audience, viewer));
}

/**
 * What the task has, which decides which composer options mean anything on it.
 * Without it (older callers), every option for the seat is offered.
 */
export type AudienceTaskContext = {
  /** A collaboration task (subtask): a space for exactly two organizations, with no customer. */
  isCollaborationTask: boolean;
  /** The task has at least one customer. */
  hasCustomer: boolean;
  /**
   * The viewer's organization has someone below it on this task: an open delegation to another
   * organization, or (for the owner organization) members with the legacy collaborator role.
   */
  hasCollaborators: boolean;
};

/**
 * The composer's options for a viewer seat. With a task context, only options that reach someone
 * different are offered: none on a collaboration task (every message goes to both organizations;
 * the composer then hides its picker), no customer option without a customer, and no collaborator
 * option without collaborators.
 */
export function audienceOptionsForSeat(viewer: ViewerSeat, ctx?: AudienceTaskContext): AudienceOption[] {
  const all = computeAllowedAudienceOptions({
    isCustomer: viewer.kind === "customer",
    isCollaboratorRole: viewer.kind === "delegate" || viewer.kind === "legacy",
  });
  if (!ctx || viewer.kind === "customer") return all;
  if (ctx.isCollaborationTask) return all.filter((o) => o.value === "all");
  if (viewer.kind === "owner") {
    const { hasCustomer, hasCollaborators } = ctx;
    const keep = new Set<string>(["all"]);
    if (hasCustomer) keep.add("internal");
    if (hasCustomer && hasCollaborators) keep.add("customer");
    if (hasCollaborators) keep.add("downstream");
    return all
      .filter((o) => keep.has(o.value))
      .map((o) => {
        if (o.value === "all" && !hasCollaborators)
          return { ...o, description: hasCustomer ? "Visible to the customer and your team" : "Visible to your team" };
        if (o.value === "internal" && !hasCollaborators)
          return { ...o, label: "Internal Team", description: "Visible only to your team (hidden from customer)" };
        return o;
      });
  }
  // A collaborator organization on an old-style delegated task. A legacy collaborator has no
  // organization below it, so its "downstream" messages would reach no one.
  return ctx.hasCollaborators && viewer.kind === "delegate" ? all : all.filter((o) => o.value !== "downstream");
}

/** True when the sender may post with this audience (only the options they are offered). */
export function canPostWithAudience(
  viewer: ViewerSeat,
  audience: string | null | undefined,
  hasTarget: boolean,
  ctx?: AudienceTaskContext
): boolean {
  if (hasTarget) return (audience ?? "direct") === "direct" || audience === "all";
  const value = audience ?? "all";
  return audienceOptionsForSeat(viewer, ctx).some((o) => o.value === value);
}

/** The seat a sender writes from now (for validating mentions and recipients of a new message). */
export function authorSeatFromViewer(viewer: ViewerSeat): AuthorSeat {
  switch (viewer.kind) {
    case "owner":
      return { kind: "owner", orgId: viewer.orgId };
    case "legacy":
      return { kind: "legacy", orgId: viewer.orgId, userId: viewer.userId };
    case "delegate":
      return { kind: "delegate", orgId: viewer.orgId, parentOrgId: viewer.parentOrgId };
    case "customer":
      return { kind: "customer", ownerOrgId: viewer.ownerOrgId };
  }
}

/**
 * The position stored on a message when it was written (migration 0075). All null on legacy
 * messages, which are judged by the inferred seats instead.
 */
export type StoredAttribution = {
  authorOrgId: string | null;
  authorSeat: string | null;
  authorDelegationId: string | null;
};

/** What to record for a message the viewer writes now; null when the seat cannot be recorded. */
export function attributionForSeat(viewer: ViewerSeat): StoredAttribution | null {
  switch (viewer.kind) {
    case "owner":
      return { authorOrgId: viewer.orgId, authorSeat: "owner", authorDelegationId: null };
    case "legacy":
      return { authorOrgId: viewer.orgId, authorSeat: "legacy", authorDelegationId: null };
    case "delegate":
      return viewer.delegationId ? { authorOrgId: viewer.orgId, authorSeat: "delegate", authorDelegationId: viewer.delegationId } : null;
    case "customer":
      return { authorOrgId: viewer.ownerOrgId, authorSeat: "customer", authorDelegationId: null };
  }
}

/**
 * The author's one seat from a stored attribution, checked against the task as it is recorded:
 * - `undefined`: no attribution (legacy message) — use the inferred seats;
 * - `null`: an attribution that does not fit the task (wrong owner org, missing or mismatched
 *   edge) — fail closed, the message is shown to its author only.
 * The edge is the one written down, whatever happened to it since (revoked, replaced): it says
 * only who the author was then. Whether a viewer may open the task at all is decided elsewhere,
 * from the live tree, so an attribution never grants access.
 */
export function seatFromAttribution(
  attribution: StoredAttribution | null | undefined,
  task: {
    ownerOrgId: string;
    authorUserId: string;
    edge?: { id: string; delegatedToOrgId: string; delegatedByOrgId: string } | null;
  }
): AuthorSeat | null | undefined {
  if (!attribution?.authorSeat) return undefined;
  const { authorOrgId, authorSeat, authorDelegationId } = attribution;
  switch (authorSeat) {
    case "owner":
      return authorOrgId === task.ownerOrgId && !authorDelegationId ? { kind: "owner", orgId: authorOrgId } : null;
    case "legacy":
      return authorOrgId === task.ownerOrgId && !authorDelegationId ? { kind: "legacy", orgId: authorOrgId, userId: task.authorUserId } : null;
    case "customer":
      return authorOrgId === task.ownerOrgId && !authorDelegationId ? { kind: "customer", ownerOrgId: authorOrgId } : null;
    case "delegate": {
      const edge = task.edge;
      if (!authorOrgId || !edge || edge.id !== authorDelegationId || edge.delegatedToOrgId !== authorOrgId) return null;
      return { kind: "delegate", orgId: authorOrgId, parentOrgId: edge.delegatedByOrgId };
    }
    default:
      return null;
  }
}

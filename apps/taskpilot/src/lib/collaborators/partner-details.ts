import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import {
  columns,
  companyGstRegistrations,
  companyProfiles,
  memberships,
  orgDelegationLinks,
  organizations,
  profiles,
  taskDelegations,
  tasks,
} from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";
import { canManageOrgCollaborators, type OrgMembershipRole } from "@/lib/auth/roles";
import { collaborationSplitHref, delegatedBoardTaskHref } from "@/lib/tasks/collaboration-links";
import { findPartnershipBoard, partnershipBoardHref } from "@/lib/tasks/partnership-boards";
import { acceptedCollaborationRecordCondition } from "@/lib/tasks/visibility";

/**
 * Everything one organization may see about a partner organization it is connected with, for
 * the collaborator details screen (Organization settings → Team → Collaborators → an organization).
 *
 * Owners and admins of the caller's organization only (the same people who manage collaborators).
 * Until the partnership is accepted, a request this organization sent shows only the email it
 * typed (the other organization stays unnamed); a request it received shows only who sent it.
 * Company details and the partner's admins are shown only once the two are connected.
 */

export type PersonDTO = {
  userId: string;
  displayName: string | null;
  email: string | null;
  avatarUrl: string | null;
};

export type CollaborationTaskState = "invited" | "on_hold" | "active" | "declined" | "stopped";

export type CollaborationTaskDTO = {
  delegationId: string;
  taskId: string;
  title: string;
  priority: string;
  state: CollaborationTaskState;
  /** The column the task is in on the partnership board. */
  column: string | null;
  completed: boolean;
  dueDate: string | null;
  sharedAt: string;
  sharedBy: string | null;
  endedAt: string | null;
  endedReason: string | null;
  waitingNote: string | null;
  /** Where it opens for the caller; null when it cannot be opened from here (e.g. not accepted yet). */
  href: string | null;
};

export type CollaboratorDetails = {
  link: {
    id: string;
    status: "pending" | "approved" | "revoked";
    direction: "outgoing" | "incoming";
    createdAt: string;
    approvedAt: string | null;
    invitedEmail: string | null;
  };
  /** Null while the other organization is not to be named (an unanswered request we sent). */
  partner: {
    id: string;
    name: string;
    organizationCode: string;
    orgIdentifier: string;
    logoUrl: string | null;
    description: string | null;
    createdAt: string | null;
  } | null;
  company: {
    companyName: string;
    tradeName: string | null;
    tagline: string | null;
    businessType: string | null;
    email: string | null;
    phone: string | null;
    website: string | null;
    address: string | null;
    gstNumber: string | null;
    cinNumber: string | null;
    gstRegistrations: Array<{ gstin: string; state: string }>;
  } | null;
  requestedBy: (PersonDTO & { side: "us" | "partner" }) | null;
  approvedBy: (PersonDTO & { side: "us" | "partner" }) | null;
  /** The partner's owners and admins: the people who answer collaborations there. */
  partnerAdmins: Array<PersonDTO & { role: string }>;
  sharedWithPartner: CollaborationTaskDTO[];
  sharedWithUs: CollaborationTaskDTO[];
  boards: { sharedWithPartnerHref: string | null; sharedWithUsHref: string | null };
};

export type CollaboratorDetailsResult =
  | { ok: true; data: CollaboratorDetails }
  | { ok: false; code: "FORBIDDEN" | "NOT_FOUND" };

export async function loadCollaboratorDetails(
  db: DbExecutor,
  args: { orgId: string; linkId: string; userId: string; backHref?: string | null }
): Promise<CollaboratorDetailsResult> {
  const { orgId, linkId, userId } = args;

  const [membership] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, userId), eq(memberships.status, "active")))
    .limit(1);
  if (!membership || !canManageOrgCollaborators(membership.role as OrgMembershipRole)) {
    return { ok: false, code: "FORBIDDEN" };
  }

  const [link] = await db
    .select()
    .from(orgDelegationLinks)
    .where(
      and(
        eq(orgDelegationLinks.id, linkId),
        or(eq(orgDelegationLinks.sourceOrgId, orgId), eq(orgDelegationLinks.targetOrgId, orgId))
      )
    )
    .limit(1);
  if (!link || link.status === "revoked") return { ok: false, code: "NOT_FOUND" };

  const outgoing = link.sourceOrgId === orgId;
  const partnerId = outgoing ? link.targetOrgId : link.sourceOrgId;
  const connected = link.status === "approved";
  // An unanswered request this organization sent by email: who it reached stays hidden.
  // Invited by email: the organization stays unnamed until it accepts. Invited by name/code: the
  // sender found it, so it is named.
  const masked = outgoing && !connected && Boolean(link.invitedEmail);

  const peopleIds = [link.requestedByUserId, link.approvedByUserId].filter((id): id is string => Boolean(id));
  const people = new Map<string, PersonDTO>();
  if (peopleIds.length > 0) {
    const rows = await db
      .select({ userId: profiles.userId, displayName: profiles.displayName, email: profiles.email, avatarUrl: profiles.avatarUrl })
      .from(profiles)
      .where(inArray(profiles.userId, peopleIds));
    for (const p of rows) people.set(p.userId, p);
  }
  // The requester is on the source side; the approver on the target side.
  const requestedBy = link.requestedByUserId ? people.get(link.requestedByUserId) ?? null : null;
  const approvedBy = link.approvedByUserId ? people.get(link.approvedByUserId) ?? null : null;

  const base: CollaboratorDetails = {
    link: {
      id: link.id,
      status: link.status as CollaboratorDetails["link"]["status"],
      direction: outgoing ? "outgoing" : "incoming",
      createdAt: link.createdAt.toISOString(),
      approvedAt: link.approvedAt ? link.approvedAt.toISOString() : null,
      invitedEmail: outgoing ? link.invitedEmail ?? null : null,
    },
    partner: null,
    company: null,
    requestedBy: requestedBy ? { ...requestedBy, side: outgoing ? "us" : "partner" } : null,
    approvedBy: approvedBy && connected ? { ...approvedBy, side: outgoing ? "partner" : "us" } : null,
    partnerAdmins: [],
    sharedWithPartner: [],
    sharedWithUs: [],
    boards: { sharedWithPartnerHref: null, sharedWithUsHref: null },
  };
  if (masked) return { ok: true, data: base };

  const [org] = await db
    .select({
      id: organizations.id,
      name: organizations.name,
      organizationCode: organizations.organizationCode,
      orgIdentifier: organizations.orgIdentifier,
      logoUrl: organizations.logoUrl,
      description: organizations.description,
      createdAt: organizations.createdAt,
    })
    .from(organizations)
    .where(eq(organizations.id, partnerId))
    .limit(1);
  base.partner = org
    ? { ...org, createdAt: org.createdAt ? org.createdAt.toISOString() : null }
    : { id: partnerId, name: "Partner organization", organizationCode: "", orgIdentifier: "", logoUrl: null, description: null, createdAt: null };

  // A request we received and have not answered: who asked, nothing more.
  if (!connected) return { ok: true, data: base };

  const [company] = await db
    .select({
      id: companyProfiles.id,
      companyName: companyProfiles.companyName,
      tradeName: companyProfiles.tradeName,
      tagline: companyProfiles.tagline,
      businessType: companyProfiles.businessType,
      email: companyProfiles.companyEmail,
      phone: companyProfiles.companyPhone,
      website: companyProfiles.website,
      address: companyProfiles.address,
      gstNumber: companyProfiles.gstNumber,
      cinNumber: companyProfiles.cinNumber,
    })
    .from(companyProfiles)
    .where(eq(companyProfiles.orgId, partnerId))
    .limit(1);
  if (company) {
    const gst = await db
      .select({ gstin: companyGstRegistrations.gstin, state: companyGstRegistrations.state, status: companyGstRegistrations.registrationStatus })
      .from(companyGstRegistrations)
      .where(eq(companyGstRegistrations.companyProfileId, company.id));
    const { id: _id, ...rest } = company;
    base.company = {
      ...rest,
      gstRegistrations: gst
        .filter((g): g is typeof g & { gstin: string } => Boolean(g.gstin) && (g.status ?? "Active") === "Active")
        .map((g) => ({ gstin: g.gstin, state: g.state })),
    };
  }

  const admins = await db
    .select({
      userId: profiles.userId,
      displayName: profiles.displayName,
      email: profiles.email,
      avatarUrl: profiles.avatarUrl,
      role: memberships.role,
    })
    .from(memberships)
    .innerJoin(profiles, eq(profiles.userId, memberships.userId))
    .where(
      and(
        eq(memberships.orgId, partnerId),
        eq(memberships.status, "active"),
        inArray(memberships.role, ["owner", "admin"])
      )
    );
  const seenAdmins = new Set<string>();
  base.partnerAdmins = admins
    .filter((a) => (seenAdmins.has(a.userId) ? false : (seenAdmins.add(a.userId), true)))
    .sort((a, b) => (a.role === b.role ? 0 : a.role === "owner" ? -1 : 1));

  const [outBoard, inBoard] = await Promise.all([
    findPartnershipBoard(db, { ownerOrgId: orgId, partnerOrgId: partnerId }),
    findPartnershipBoard(db, { ownerOrgId: partnerId, partnerOrgId: orgId }),
  ]);
  base.boards = {
    sharedWithPartnerHref: outBoard ? partnershipBoardHref(outBoard) : null,
    sharedWithUsHref: inBoard ? partnershipBoardHref(inBoard) : null,
  };

  // Collaborations between the two (each is one shared task on the partnership board).
  const rows = await db
    .select({
      delegationId: taskDelegations.id,
      byOrgId: taskDelegations.delegatedByOrgId,
      byUserId: taskDelegations.delegatedByUserId,
      status: taskDelegations.status,
      createdAt: taskDelegations.createdAt,
      endedAt: taskDelegations.endedAt,
      endedReason: taskDelegations.endedReason,
      waitingNote: taskDelegations.waitingNote,
      taskId: tasks.id,
      taskOrgId: tasks.orgId,
      title: tasks.title,
      priority: tasks.priority,
      boardId: tasks.boardId,
      parentTaskId: tasks.parentTaskId,
      dueDate: tasks.dueDate,
      completedAt: tasks.completedAt,
      column: columns.name,
      isRecord: sql<boolean>`${acceptedCollaborationRecordCondition(taskDelegations.id)}`,
    })
    .from(taskDelegations)
    .innerJoin(tasks, eq(tasks.id, taskDelegations.taskId))
    .leftJoin(columns, eq(columns.id, tasks.columnId))
    .where(
      and(
        isNull(taskDelegations.parentDelegationId),
        or(
          and(eq(taskDelegations.delegatedByOrgId, orgId), eq(taskDelegations.delegatedToOrgId, partnerId)),
          and(eq(taskDelegations.delegatedByOrgId, partnerId), eq(taskDelegations.delegatedToOrgId, orgId))
        )
      )
    )
    .orderBy(desc(taskDelegations.createdAt))
    .limit(500);

  const sharerIds = [...new Set(rows.map((r) => r.byUserId))];
  const sharers = new Map<string, string | null>();
  if (sharerIds.length > 0) {
    const sharerRows = await db
      .select({ userId: profiles.userId, displayName: profiles.displayName, email: profiles.email })
      .from(profiles)
      .where(inArray(profiles.userId, sharerIds));
    for (const s of sharerRows) sharers.set(s.userId, s.displayName || s.email);
  }

  const back = args.backHref ? `&back=${encodeURIComponent(args.backHref)}` : "";
  for (const r of rows) {
    const ours = r.byOrgId === orgId;
    const state = (r.status === "pending" ? "invited" : r.status === "revoked" ? "stopped" : r.status) as CollaborationTaskState;
    if (!["invited", "on_hold", "active", "declined", "stopped"].includes(state)) continue;
    // What the partner shared with us: only what we can see (not declined, and a stopped one only
    // when we had accepted it and keep it as our record).
    if (!ours && (state === "declined" || (state === "stopped" && !r.isRecord))) continue;

    let href: string | null = null;
    if (ours) {
      href = r.parentTaskId
        ? `${collaborationSplitHref(r.parentTaskId, r.taskId)}${back}`
        : r.taskOrgId === orgId
          ? `/board/${r.boardId}?task=${encodeURIComponent(r.taskId)}`
          : null;
    } else if (state === "active" || state === "stopped") {
      href = delegatedBoardTaskHref(r.boardId, r.taskId);
    }

    const dto: CollaborationTaskDTO = {
      delegationId: r.delegationId,
      taskId: r.taskId,
      title: r.title,
      priority: r.priority ?? "medium",
      state,
      column: r.column ?? null,
      completed: r.completedAt != null,
      dueDate: r.dueDate ? r.dueDate.toISOString() : null,
      sharedAt: r.createdAt.toISOString(),
      sharedBy: sharers.get(r.byUserId) ?? null,
      endedAt: r.endedAt ? r.endedAt.toISOString() : null,
      endedReason: r.endedReason ?? null,
      waitingNote: r.waitingNote ?? null,
      href,
    };
    (ours ? base.sharedWithPartner : base.sharedWithUs).push(dto);
  }

  return { ok: true, data: base };
}

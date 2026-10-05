import { and, eq, isNotNull } from "drizzle-orm";
import {
  customers,
  invitations,
  memberships,
  taskCollaborators,
  taskCustomers,
} from "@/db/schema";
import { isCollaboratorRole, type OrgMembershipRole } from "@/lib/auth/roles";
import { portalCustomerForUser } from "@/lib/customers/portal";
import { parseMentionsFromHtml } from "@/lib/mentions/html";
import { uniqueMentions } from "@/lib/mentions/token";
import { isLikelyHtml } from "@/lib/richtext/serialize";
import type { DbExecutor } from "@/lib/clone/db-executor";

export type ConversationAudience =
  | "all"
  | "upstream"
  | "downstream"
  | "internal"
  | "customer"
  | "direct";

export const SCOPED_AUDIENCES = ["all", "upstream", "downstream", "internal", "customer"] as const;

export type AudienceOption = {
  value: ConversationAudience;
  label: string;
  description: string;
};

/**
 * Pure helper function to compute visible comment author IDs across collaboration tiers.
 */
export function computeAllowedConversationAuthorIds(params: {
  callerUserId: string;
  isCustomer: boolean;
  isCollaboratorRole: boolean;
  isSubCollaborator?: boolean;
  delegatorUserId?: string | null;
  regularOrgMemberIds: Set<string>;
  inviterMap: Map<string, string>;
  taskCollaboratorUserIds: string[];
  customerUserIds: string[];
}): Set<string> {
  const {
    callerUserId,
    isCustomer,
    isCollaboratorRole,
    isSubCollaborator,
    delegatorUserId,
    regularOrgMemberIds,
    inviterMap,
    taskCollaboratorUserIds,
    customerUserIds,
  } = params;

  if (isCustomer) {
    // Customer can only communicate with Project Leads/Org Members and fellow Customer users
    return new Set([...customerUserIds, ...regularOrgMemberIds]);
  }

  if (!isCollaboratorRole) {
    // Tier 1 (Task Creator / Org Members):
    // Can communicate with:
    // 1. Regular Org Members
    // 2. Direct Collaborators (Contractor 1 / 3rd Party)
    // 3. Customer
    // Sub-collaborators (Ajay, Vijay) are strictly excluded!
    const directCollabs = taskCollaboratorUserIds.filter((uid) => {
      const inviter = inviterMap.get(uid);
      if (inviter && !regularOrgMemberIds.has(inviter)) {
        return false;
      }
      return true;
    });

    return new Set([
      ...regularOrgMemberIds,
      ...directCollabs,
      ...customerUserIds,
      callerUserId,
    ]);
  }

  if (isSubCollaborator && delegatorUserId) {
    // Tier 3+ (Sub-collaborator, e.g. Ajay):
    // Can communicate with:
    // 1. Self
    // 2. Direct Delegator (e.g. 3rd Party)
    // 3. Sub-collaborators invited by Self
    const mySubCollabs = taskCollaboratorUserIds.filter(
      (uid) => inviterMap.get(uid) === callerUserId
    );

    return new Set([callerUserId, delegatorUserId, ...mySubCollabs]);
  }

  // Tier 2 (Direct Collaborator, e.g. 3rd Party):
  // Can communicate with:
  // 1. Self
  // 2. Delegator Org Members (Tier 1)
  // 3. Direct Sub-collaborators invited by Self (Ajay)
  const mySubCollabs = taskCollaboratorUserIds.filter(
    (uid) => inviterMap.get(uid) === callerUserId
  );

  return new Set([
    callerUserId,
    ...regularOrgMemberIds,
    ...mySubCollabs,
  ]);
}

/**
 * Pure helper function to check whether a specific message is visible to a viewer
 * based on tier boundary rules and targeted audience / recipient.
 */
export function isConversationMessageVisible(params: {
  viewerUserId: string;
  viewerIsCustomer: boolean;
  viewerIsCollaborator: boolean;
  viewerIsSubCollaborator?: boolean;
  viewerDelegatorUserId?: string | null;
  regularOrgMemberIds: Set<string>;
  customerUserIds: string[];
  inviterMap: Map<string, string>;
  taskCollaboratorUserIds?: string[];
  message: {
    authorUserId: string;
    body?: string | null;
    targetAudience?: string | null;
    targetUserId?: string | null;
  };
}): boolean {
  const {
    viewerUserId,
    viewerIsCustomer,
    viewerIsCollaborator,
    viewerIsSubCollaborator,
    viewerDelegatorUserId,
    regularOrgMemberIds,
    customerUserIds,
    inviterMap,
    message,
  } = params;

  // 1. Author can always see their own sent message
  if (message.authorUserId === viewerUserId) {
    return true;
  }

  // 2. Direct recipient targeting
  if (message.targetUserId) {
    return message.targetUserId === viewerUserId;
  }

  // 3. Mentions targeting: Mentioning a participant ensures they can see it
  if (message.body) {
    const mentions = isLikelyHtml(message.body)
      ? parseMentionsFromHtml(message.body)
      : uniqueMentions(message.body);
    if (mentions.length > 0) {
      const isMemberMentioned = mentions.some(
        (m) => m.type === "member" && m.id === viewerUserId
      );
      if (isMemberMentioned) return true;

      if (viewerIsCustomer) {
        const isCustMentioned = mentions.some((m) => m.type === "customer");
        if (isCustMentioned && customerUserIds.includes(viewerUserId)) {
          return true;
        }
      }
    }
  }

  const audience = (message.targetAudience ?? "all") as ConversationAudience;
  const authorUserId = message.authorUserId;
  const authorIsCustomer = customerUserIds.includes(authorUserId);
  const authorIsOrgMember = regularOrgMemberIds.has(authorUserId);
  const authorInviterId = inviterMap.get(authorUserId);
  const authorIsSubCollaborator = Boolean(
    authorInviterId && !regularOrgMemberIds.has(authorInviterId)
  );

  // 3. Customer Viewer (Tier 0)
  if (viewerIsCustomer) {
    if (!authorIsOrgMember && !authorIsCustomer) return false;
    return audience === "all" || audience === "customer";
  }

  // If author is Customer, visible only to Org Members and Customers
  if (authorIsCustomer) {
    if (audience === "customer" || audience === "all") {
      return regularOrgMemberIds.has(viewerUserId) || customerUserIds.includes(viewerUserId);
    }
    return false;
  }

  // 4. Customer-targeted message
  if (audience === "customer") {
    return regularOrgMemberIds.has(viewerUserId) || viewerIsCustomer;
  }

  // 5. Internal team message (Org Members + Direct Collaborators, hidden from Customer)
  if (audience === "internal") {
    if (viewerIsCustomer) return false;
    if (regularOrgMemberIds.has(viewerUserId)) return true;
    if (viewerIsCollaborator && !viewerIsSubCollaborator) {
      return authorIsOrgMember;
    }
    return false;
  }

  // 6. Upstream targeted message (Directed to delegator / project lead)
  if (audience === "upstream") {
    if (!authorIsSubCollaborator && authorInviterId && regularOrgMemberIds.has(authorInviterId)) {
      return regularOrgMemberIds.has(viewerUserId);
    }
    if (authorIsSubCollaborator && authorInviterId) {
      return viewerUserId === authorInviterId;
    }
    return false;
  }

  // 7. Downstream targeted message (Directed to delegatee / sub-contractors)
  if (audience === "downstream") {
    if (authorIsOrgMember) {
      const viewerInviterId = inviterMap.get(viewerUserId);
      return Boolean(viewerInviterId && regularOrgMemberIds.has(viewerInviterId));
    }
    const viewerInviterId = inviterMap.get(viewerUserId);
    return viewerInviterId === authorUserId;
  }

  // 8. Audience === 'all': evaluate standard author tier boundary
  const allowedAuthors = computeAllowedConversationAuthorIds({
    callerUserId: viewerUserId,
    isCustomer: viewerIsCustomer,
    isCollaboratorRole: viewerIsCollaborator,
    isSubCollaborator: viewerIsSubCollaborator,
    delegatorUserId: viewerDelegatorUserId,
    regularOrgMemberIds,
    inviterMap,
    taskCollaboratorUserIds: params.taskCollaboratorUserIds ?? Array.from(inviterMap.keys()),
    customerUserIds,
  });

  return allowedAuthors.has(authorUserId);
}

/**
 * Returns available audience options for a user composing a message.
 */
export function computeAllowedAudienceOptions(params: {
  isCustomer: boolean;
  isCollaboratorRole: boolean;
  isSubCollaborator?: boolean;
}): AudienceOption[] {
  const { isCustomer, isCollaboratorRole } = params;

  if (isCustomer) {
    return [
      {
        value: "all",
        label: "Everyone in Conversation",
        description: "Visible to you and the Project Lead",
      },
      {
        value: "customer",
        label: "Project Lead Channel",
        description: "Direct to Project Lead and organization members",
      },
    ];
  }

  if (!isCollaboratorRole) {
    // Task Creator / Org Owner / Admin / Member
    return [
      {
        value: "all",
        label: "Everyone in Conversation",
        description: "Visible to customer, team members, and collaborators",
      },
      {
        value: "internal",
        label: "Internal Team & Collaborators",
        description: "Visible to internal members and collaborators (hidden from customer)",
      },
      {
        value: "customer",
        label: "Customer Channel",
        description: "Visible only to customer and internal team (hidden from collaborators)",
      },
      {
        value: "downstream",
        label: "To Collaborators",
        description: "Visible to internal team and assigned collaborators",
      },
    ];
  }

  // Collaborators (Direct or Sub-collaborators)
  return [
    {
      value: "all",
      label: "Everyone in Conversation",
      description: "Visible to project leads and your assigned collaborators",
    },
    {
      value: "upstream",
      label: "To Project Lead",
      description: "Visible only to you and the project lead (hidden from downstream collaborators)",
    },
    {
      value: "downstream",
      label: "To Assigned Collaborators",
      description: "Visible only to you and your assigned collaborators (hidden from project lead)",
    },
  ];
}

export type ConversationViewerContext = {
  callerUserId: string;
  isCustomer: boolean;
  isCollaboratorRole: boolean;
  isSubCollaborator: boolean;
  delegatorUserId: string | null;
  regularOrgMemberIds: Set<string>;
  customerUserIds: string[];
  inviterMap: Map<string, string>;
  allowedAuthorUserIds: Set<string>;
  audienceOptions: AudienceOption[];
};

/**
 * Resolves full conversation boundary context for a caller accessing a task conversation.
 */
export async function resolveConversationBoundaryContext(
  executor: DbExecutor,
  params: {
    taskId: string;
    callerUserId: string;
    orgId: string | null;
    workspaceRole?: OrgMembershipRole | string | null;
  }
): Promise<ConversationViewerContext | null> {
  const { taskId, callerUserId, orgId, workspaceRole } = params;
  if (!orgId) return null;

  // 1. Find task customer user IDs
  const taskCustRows = await executor
    .select({ userId: customers.userId })
    .from(taskCustomers)
    .innerJoin(customers, eq(customers.id, taskCustomers.customerId))
    .where(eq(taskCustomers.taskId, taskId));
  const customerUserIds = taskCustRows
    .map((r) => r.userId)
    .filter((id): id is string => Boolean(id));

  const isCustomer = customerUserIds.includes(callerUserId);

  // 2. Fetch all active memberships in org
  const allOrgMemberships = await executor
    .select({
      userId: memberships.userId,
      role: memberships.role,
      invitedByUserId: memberships.invitedByUserId,
    })
    .from(memberships)
    .where(and(eq(memberships.orgId, orgId), eq(memberships.status, "active")));

  const callerMembership = allOrgMemberships.find((m) => m.userId === callerUserId);
  const isCollab = Boolean(
    (workspaceRole && isCollaboratorRole(workspaceRole)) ||
    (callerMembership && isCollaboratorRole(callerMembership.role))
  );

  const regularOrgMemberIds = new Set(
    allOrgMemberships
      .filter((m) => m.role === "owner" || m.role === "admin" || m.role === "member")
      .map((m) => m.userId)
  );

  const inviterMap = new Map<string, string>();
  for (const m of allOrgMemberships) {
    if (m.invitedByUserId) inviterMap.set(m.userId, m.invitedByUserId);
  }

  // Supplement inviter tracking from invitations
  const allOrgInvitations = await executor
    .select({
      acceptedByUserId: invitations.acceptedByUserId,
      invitedByUserId: invitations.invitedByUserId,
    })
    .from(invitations)
    .where(
      and(
        eq(invitations.orgId, orgId),
        isNotNull(invitations.acceptedByUserId),
        isNotNull(invitations.invitedByUserId)
      )
    );
  for (const inv of allOrgInvitations) {
    if (inv.acceptedByUserId && inv.invitedByUserId && !inviterMap.has(inv.acceptedByUserId)) {
      inviterMap.set(inv.acceptedByUserId, inv.invitedByUserId);
    }
  }

  // 3. Find task collaborators
  const taskCollabRows = await executor
    .select({ userId: taskCollaborators.userId })
    .from(taskCollaborators)
    .where(eq(taskCollaborators.taskId, taskId));
  const taskCollaboratorUserIds = taskCollabRows.map((r) => r.userId);

  // 5. Determine if caller is sub-collaborator
  const callerInviterId = inviterMap.get(callerUserId);
  const isSubCollab = isCollab && Boolean(callerInviterId && !regularOrgMemberIds.has(callerInviterId));

  const allowedAuthorUserIds = computeAllowedConversationAuthorIds({
    callerUserId,
    isCustomer,
    isCollaboratorRole: isCollab,
    isSubCollaborator: isSubCollab,
    delegatorUserId: callerInviterId ?? null,
    regularOrgMemberIds,
    inviterMap,
    taskCollaboratorUserIds,
    customerUserIds,
  });

  const audienceOptions = computeAllowedAudienceOptions({
    isCustomer,
    isCollaboratorRole: isCollab,
    isSubCollaborator: isSubCollab,
  });

  return {
    callerUserId,
    isCustomer,
    isCollaboratorRole: isCollab,
    isSubCollaborator: isSubCollab,
    delegatorUserId: callerInviterId ?? null,
    regularOrgMemberIds,
    customerUserIds,
    inviterMap,
    allowedAuthorUserIds,
    audienceOptions,
  };
}

/**
 * Resolves all allowed author user IDs for a caller accessing a task conversation.
 */
export async function resolveConversationBoundaryAuthorIds(
  executor: DbExecutor,
  params: {
    taskId: string;
    callerUserId: string;
    orgId: string | null;
    workspaceRole?: string | null;
  }
): Promise<Set<string> | null> {
  const ctx = await resolveConversationBoundaryContext(executor, params);
  return ctx ? ctx.allowedAuthorUserIds : null;
}

/** For each audience, the authors whose untargeted messages this viewer may see. */
export function visibleAuthorsByAudience(ctx: ConversationViewerContext) {
  const candidates = new Set<string>([
    ...ctx.regularOrgMemberIds,
    ...ctx.customerUserIds,
    ...ctx.allowedAuthorUserIds,
    ...ctx.inviterMap.keys(),
    ...ctx.inviterMap.values(),
  ]);

  return Object.fromEntries(
    SCOPED_AUDIENCES.map((audience) => [
      audience,
      [...candidates].filter((authorUserId) =>
        isConversationMessageVisible({
          viewerUserId: ctx.callerUserId,
          viewerIsCustomer: ctx.isCustomer,
          viewerIsCollaborator: ctx.isCollaboratorRole,
          viewerIsSubCollaborator: ctx.isSubCollaborator,
          viewerDelegatorUserId: ctx.delegatorUserId,
          regularOrgMemberIds: ctx.regularOrgMemberIds,
          customerUserIds: ctx.customerUserIds,
          inviterMap: ctx.inviterMap,
          message: {
            authorUserId,
            targetAudience: audience,
            targetUserId: null,
            body: null,
          },
        })
      ),
    ])
  ) as Record<(typeof SCOPED_AUDIENCES)[number], string[]>;
}

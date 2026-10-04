import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, ilike, inArray, or, sql, isNull, isNotNull } from "drizzle-orm";
import { db } from "@/data/store";
import { customers, memberships, profiles, taskAssignees, taskCollaborators, taskCustomers, invitations } from "@/db/schema";
import { getServerUser } from "@/lib/auth";
import { canViewAllTasks, isCollaboratorRole, type OrgMembershipRole } from "@/lib/auth/roles";
import { getTaskAccessContext } from "@/lib/worklog/server";

const QuerySchema = z.object({
  taskId: z.string().uuid(),
  q: z.string().trim().max(100).optional().default(""),
  types: z.string().optional().default("member,customer"),
  limit: z.coerce.number().int().min(1).max(20).optional().default(8),
});

export type MentionMemberResult = {
  id: string;
  displayName: string;
  email: string;
  avatarUrl: string | null;
};

export type MentionCustomerResult = {
  id: string;
  customerName: string;
  companyName: string | null;
  email: string;
  hasPortalAccess: boolean;
};

/**
 * GET /api/mentions/search?taskId=&q=&types=member,customer&limit=
 * Workspace-scoped people search for the @mention picker. Access is resolved
 * via the task so we never leak members/customers outside the task's tier boundary.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const parsed = QuerySchema.parse({
      taskId: searchParams.get("taskId"),
      q: searchParams.get("q") ?? undefined,
      types: searchParams.get("types") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
    });

    const access = await getTaskAccessContext(parsed.taskId, user.id);
    if (!access) {
      return NextResponse.json(
        { ok: false, error: "Task not found or access denied" },
        { status: 404 }
      );
    }

    const wantTypes = new Set(parsed.types.split(",").map((t) => t.trim()));
    const orgId = access.task.orgId;
    const workspaceId = access.task.workspaceId;
    const like = parsed.q ? `%${parsed.q}%` : "";

    let members: MentionMemberResult[] = [];
    let customerResults: MentionCustomerResult[] = [];

    const isCollab = Boolean(access.workspace && isCollaboratorRole(access.workspace.role));

    if (wantTypes.has("member") && orgId) {
      // Find all memberships in this org
      const allOrgMemberships = await db
        .select({
          userId: memberships.userId,
          role: memberships.role,
          invitedByUserId: memberships.invitedByUserId,
        })
        .from(memberships)
        .where(
          and(
            eq(memberships.orgId, orgId),
            eq(memberships.status, "active")
          )
        );

      const regularOrgMemberIds = new Set(
        allOrgMemberships
          .filter((m) => m.role === "owner" || m.role === "admin" || m.role === "member")
          .map((m) => m.userId)
      );

      const inviterMap = new Map<string, string>();
      for (const m of allOrgMemberships) {
        if (m.invitedByUserId) {
          inviterMap.set(m.userId, m.invitedByUserId);
        }
      }

      // Supplement inviter tracking from invitations
      const allInvitations = await db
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
      for (const inv of allInvitations) {
        if (inv.acceptedByUserId && inv.invitedByUserId && !inviterMap.has(inv.acceptedByUserId)) {
          inviterMap.set(inv.acceptedByUserId, inv.invitedByUserId);
        }
      }

      // Direct participants on this task
      const [assigneeRows, collabRows] = await Promise.all([
        db.select({ userId: taskAssignees.userId }).from(taskAssignees).where(eq(taskAssignees.taskId, parsed.taskId)),
        db.select({ userId: taskCollaborators.userId }).from(taskCollaborators).where(eq(taskCollaborators.taskId, parsed.taskId)),
      ]);
      const participantIds = new Set([...assigneeRows, ...collabRows].map((r) => r.userId));
      const accessibleIds = new Set(
        allOrgMemberships
          .filter((m) => canViewAllTasks(m.role as OrgMembershipRole) || participantIds.has(m.userId))
          .map((m) => m.userId)
      );

      // Caller's inviter (if caller is a collaborator)
      const callerInviterId = inviterMap.get(user.id);
      const isSubCollab = isCollab && Boolean(callerInviterId && !regularOrgMemberIds.has(callerInviterId));

      let allowedUserIds: Set<string>;

      if (!isCollab) {
        // Main Owner / Org Member (Tier 1):
        // Can mention:
        // 1. All regular org members (owner, admin, member)
        // 2. Direct collaborators of this org (invited by regular org members, e.g. 3rd party)
        // Sub-collaborators (e.g. Ajay, invited by 3rd party) are STRICTLY EXCLUDED!
        allowedUserIds = new Set(
          allOrgMemberships
            .filter((m) => {
              if (m.role === "owner" || m.role === "admin" || m.role === "member") return true;
              if (m.role === "collaborator") {
                const inviter = inviterMap.get(m.userId) ?? m.invitedByUserId;
                return Boolean(inviter && regularOrgMemberIds.has(inviter));
              }
              return false;
            })
            .map((m) => m.userId)
        );
      } else if (isSubCollab) {
        // Sub-collaborator (Tier 3+, e.g. Ajay):
        // Can mention:
        // 1. Themselves
        // 2. Their direct delegator (3rd party)
        // 3. Any collaborators they invited
        allowedUserIds = new Set(
          allOrgMemberships
            .filter((m) => {
              if (m.userId === user.id) return true;
              if (callerInviterId && m.userId === callerInviterId) return true;
              const inviter = inviterMap.get(m.userId) ?? m.invitedByUserId;
              if (inviter === user.id) return true;
              return false;
            })
            .map((m) => m.userId)
        );
      } else {
        // Direct Collaborator (Tier 2, e.g. 3rd party):
        // Can mention:
        // 1. Themselves
        // 2. Direct delegator / members who assigned them
        // 3. Collaborators they invited (e.g. Ajay)
        allowedUserIds = new Set(
          allOrgMemberships
            .filter((m) => {
              if (m.userId === user.id) return true;
              const inviter = inviterMap.get(m.userId) ?? m.invitedByUserId;
              if (inviter === user.id) return true;
              if (regularOrgMemberIds.has(m.userId)) return true;
              return false;
            })
            .map((m) => m.userId)
        );
      }

      // Restrict mention search to people who can actually open/view this task
      allowedUserIds = new Set([...allowedUserIds].filter((id) => accessibleIds.has(id)));

      const memberConditions = [
        inArray(memberships.userId, Array.from(allowedUserIds)),
        eq(memberships.orgId, orgId),
        eq(memberships.status, "active"),
      ];
      if (parsed.q) {
        memberConditions.push(
          or(ilike(profiles.displayName, like), ilike(profiles.email, like))!
        );
      }

      const rows = allowedUserIds.size > 0
        ? await db
            .select({
              userId: memberships.userId,
              displayName: profiles.displayName,
              email: profiles.email,
              avatarUrl: profiles.avatarUrl,
            })
            .from(memberships)
            .leftJoin(profiles, eq(profiles.userId, memberships.userId))
            .where(and(...memberConditions))
            .limit(parsed.limit)
        : [];

      members = rows.map((r) => ({
        id: r.userId,
        displayName: r.displayName ?? r.email ?? "Unknown",
        email: r.email ?? "",
        avatarUrl: r.avatarUrl ?? null,
      }));
    }

    if (!isCollab && wantTypes.has("customer") && (workspaceId || orgId)) {
      const taskCustomerRows = await db
        .select({ customerId: taskCustomers.customerId })
        .from(taskCustomers)
        .where(eq(taskCustomers.taskId, parsed.taskId));
      const taskCustomerIds = taskCustomerRows.map((r) => r.customerId);

      if (taskCustomerIds.length > 0) {
        const customerConditions = [
          inArray(customers.id, taskCustomerIds),
          eq(customers.isActive, true),
          isNull(customers.removedAt),
        ];
        if (parsed.q) {
          customerConditions.push(
            or(
              ilike(customers.customerName, like),
              ilike(customers.companyName, like),
              ilike(customers.email, like)
            )!
          );
        }
        const rows = await db
          .select({
            id: customers.id,
            customerName: customers.customerName,
            companyName: customers.companyName,
            email: customers.email,
            userId: customers.userId,
          })
          .from(customers)
          .where(and(...customerConditions))
          .orderBy(customers.customerName)
          .limit(parsed.limit);

        customerResults = rows.map((r) => ({
          id: r.id,
          customerName: r.customerName,
          companyName: r.companyName ?? null,
          email: r.email,
          hasPortalAccess: Boolean(r.userId),
        }));
      }
    }

    return NextResponse.json({ ok: true, members, customers: customerResults });
  } catch (error) {
    return NextResponse.json({ ok: false, error: String(error) }, { status: 400 });
  }
}

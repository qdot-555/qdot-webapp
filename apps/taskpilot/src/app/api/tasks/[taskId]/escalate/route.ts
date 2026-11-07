import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { db } from "@/data/store";
import {
  columns,
  customers,
  memberships,
  notifications,
  organizations,
  profiles,
  taskAssignees,
  taskCustomers,
  taskEscalations,
  tasks,
} from "@/db/schema";
import { getServerUser } from "@/lib/auth";
import { canViewAllTasks } from "@/lib/auth/roles";
import { resolveViewerSeat } from "@/lib/conversation/audience";
import { loadNeighborContacts, loadTaskNeighbors } from "@/lib/conversation/neighbors";
import { portalCustomerForUser } from "@/lib/customers/portal";
import { sendTaskEscalationEmail } from "@/lib/email";
import { filterEscalationsForViewer } from "@/lib/tasks/escalations";
import { canUserViewTask } from "@/lib/tasks/visibility";
import { filterAssigneesForRelationship, getTaskRelationshipContext } from "@/lib/tasks/task-access";
import { loadTaskAssigneesByTaskIds } from "@/lib/tasks/assignees";
import { isDelegateContext } from "@/lib/tasks/collaboration-display";
import { delegatedBoardTaskHref } from "@/lib/tasks/collaboration-links";

type RouteContext = {
  params: Promise<{ taskId: string }>;
};

const EscalateSchema = z.object({
  recipientUserId: z.string().uuid().optional().nullable(),
  urgencyLevel: z.enum(["urgent", "overdue", "blocker", "standard"]).default("urgent"),
  message: z.string().trim().max(1000).optional().nullable(),
});

interface TargetRecipientInfo {
  userId: string;
  name: string;
  email: string;
  roleLabel: string;
  avatarUrl?: string | null;
  /** A contact of the organization the task was delegated to (not the escalator's own team). */
  external?: boolean;
  organizationName?: string;
}

/**
 * Verify whether the non-customer caller has permission to view/escalate this task.
 */
async function verifyCallerTaskAccess({
  taskId,
  userId,
  taskOrgId,
  taskWorkspaceId,
}: {
  taskId: string;
  userId: string;
  taskOrgId: string | null;
  taskWorkspaceId?: string | null;
}): Promise<boolean> {
  // 1. Anyone who can open the task: the owner organization's people the board rule lets see it,
  // and every member of an organization it is live-delegated to (not only assignees). An
  // assignment row left under a revoked delegation grants nothing.
  if (await canUserViewTask(db, { taskId, userId })) return true;

  // 2. Org / Workspace membership check
  if (taskOrgId) {
    const [membership] = await db
      .select({ role: memberships.role })
      .from(memberships)
      .where(
        and(
          eq(memberships.orgId, taskOrgId),
          eq(memberships.userId, userId),
          eq(memberships.status, "active")
        )
      )
      .limit(1);

    if (membership && canViewAllTasks(membership.role)) {
      return true;
    }
  }

  if (taskWorkspaceId) {
    const [wsMembership] = await db
      .select({ role: memberships.role })
      .from(memberships)
      .where(
        and(
          eq(memberships.workspaceId, taskWorkspaceId),
          eq(memberships.userId, userId),
          eq(memberships.status, "active")
        )
      )
      .limit(1);

    if (wsMembership && canViewAllTasks(wsMembership.role)) {
      return true;
    }
  }

  return false;
}

/**
 * Computes all eligible escalation recipients for the given caller and task,
 * strictly adhering to tier boundaries.
 */
async function getEligibleRecipients({
  taskId,
  targetOrgId,
  currentUserId,
  isCustomer,
}: {
  taskId: string;
  targetOrgId: string | null;
  currentUserId: string;
  isCustomer: boolean;
}): Promise<TargetRecipientInfo[]> {
  if (!targetOrgId) return [];

  // Fetch all active memberships in this org
  const allOrgMemberships = await db
    .select({
      userId: memberships.userId,
      role: memberships.role,
      invitedByUserId: memberships.invitedByUserId,
    })
    .from(memberships)
    .where(and(eq(memberships.orgId, targetOrgId), eq(memberships.status, "active")));

  if (isCustomer) {
    // Customer boundary: Org Owner(s) and Org Admin(s) / Project Leads
    const leadMemberships = allOrgMemberships.filter(
      (m) => m.role === "owner" || m.role === "admin"
    );
    // Sort owners first, then admins
    leadMemberships.sort((a, b) => (a.role === "owner" ? -1 : 1));

    const leadUserIds = leadMemberships.map((m) => m.userId);
    if (leadUserIds.length === 0) return [];

    const leadProfiles = await db
      .select({
        userId: profiles.userId,
        displayName: profiles.displayName,
        email: profiles.email,
        avatarUrl: profiles.avatarUrl,
      })
      .from(profiles)
      .where(inArray(profiles.userId, leadUserIds));

    const profileMap = new Map(leadProfiles.map((p) => [p.userId, p]));
    const results: TargetRecipientInfo[] = [];

    for (const m of leadMemberships) {
      const p = profileMap.get(m.userId);
      if (p && p.email) {
        results.push({
          userId: p.userId,
          name: p.displayName || p.email.split("@")[0],
          email: p.email,
          roleLabel: m.role === "owner" ? "Project Lead / Task Creator" : "Project Admin",
          avatarUrl: p.avatarUrl ?? null,
        });
      }
    }
    return results;
  }

  // Non-customer caller (the owner organization's people or a collaborator organization's):
  // escalation goes down the delegation tree only — to the caller's own team's assignees on the
  // task, and to the contacts of the organizations the caller's organization delegated it to
  // (their assignees, else their owners/admins). Never to the organization above, a sibling
  // branch or anything further down than the next level.
  const callerCtx = await getTaskRelationshipContext(db, taskId, currentUserId);
  if (!callerCtx?.canViewTask) return [];
  const assigneeRows = (await loadTaskAssigneesByTaskIds(db, [taskId])).get(taskId) ?? [];
  const ownTeamIds = filterAssigneesForRelationship(assigneeRows, callerCtx)
    .map((r) => r.userId)
    .filter((id) => id !== currentUserId);

  const below: Array<{ userId: string; organizationName: string }> = [];
  const seat = await resolveViewerSeat(db, taskId, currentUserId);
  if (seat) {
    const { neighbors } = await loadTaskNeighbors(db, taskId, seat);
    for (const n of neighbors.filter((x) => x.relation === "child")) {
      for (const userId of await loadNeighborContacts(db, taskId, n)) {
        if (userId !== currentUserId && !ownTeamIds.includes(userId)) below.push({ userId, organizationName: n.orgName });
      }
    }
  }
  const ids = [...new Set([...ownTeamIds, ...below.map((b) => b.userId)])];
  if (ids.length === 0) return [];

  const recipientProfiles = await db
    .select({
      userId: profiles.userId,
      displayName: profiles.displayName,
      email: profiles.email,
      avatarUrl: profiles.avatarUrl,
    })
    .from(profiles)
    .where(inArray(profiles.userId, ids));
  const byId = new Map(recipientProfiles.filter((p) => Boolean(p.email)).map((p) => [p.userId, p]));
  const out: TargetRecipientInfo[] = [];
  for (const userId of ownTeamIds) {
    const p = byId.get(userId);
    if (p) out.push({ userId, name: p.displayName || p.email.split("@")[0], email: p.email, roleLabel: "Your team", avatarUrl: p.avatarUrl ?? null });
  }
  for (const b of below) {
    const p = byId.get(b.userId);
    if (p && !out.some((r) => r.userId === b.userId)) {
      out.push({
        userId: b.userId,
        name: p.displayName || "Collaborator contact",
        email: p.email,
        roleLabel: b.organizationName,
        avatarUrl: p.avatarUrl ?? null,
        external: true,
        organizationName: b.organizationName,
      });
    }
  }
  return out;
}

/** Another organization's contact is shown by name and organization, never by email. */
function forDisplay(r: TargetRecipientInfo): TargetRecipientInfo {
  return r.external ? { ...r, email: "" } : r;
}

/**
 * POST /api/tasks/[taskId]/escalate
 */
export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { taskId } = await context.params;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      body = {};
    }

    const parse = EscalateSchema.safeParse(body);
    if (!parse.success) {
      return NextResponse.json(
        { ok: false, error: parse.error.issues[0]?.message || "Invalid payload" },
        { status: 400 }
      );
    }

    const { recipientUserId, urgencyLevel, message } = parse.data;

    // 1. Fetch task details
    const [task] = await db
      .select({
        id: tasks.id,
        title: tasks.title,
        dueDate: tasks.dueDate,
        completedAt: tasks.completedAt,
        orgId: tasks.orgId,
        workspaceId: tasks.workspaceId,
        boardId: tasks.boardId,
        columnId: tasks.columnId,
      })
      .from(tasks)
      .where(eq(tasks.id, taskId))
      .limit(1);

    if (!task) {
      return NextResponse.json({ ok: false, error: "Task not found" }, { status: 404 });
    }

    // 2. Check if task is already completed
    if (task.completedAt) {
      return NextResponse.json(
        { ok: false, error: "Cannot escalate a completed task" },
        { status: 400 }
      );
    }

    const [col] = await db
      .select({ columnKind: columns.columnKind })
      .from(columns)
      .where(eq(columns.id, task.columnId))
      .limit(1);

    if (col?.columnKind === "done") {
      return NextResponse.json(
        { ok: false, error: "Cannot escalate a task in Done status" },
        { status: 400 }
      );
    }

    const targetOrgId = task.orgId ?? null;

    // A stopped collaboration is a read-only record: nothing is escalated on it.
    const recordCtx = await getTaskRelationshipContext(db, taskId, user.id);
    if (recordCtx?.endedCollaborationRecord) {
      return NextResponse.json({ ok: false, error: "This collaboration has been stopped: it is a read-only record" }, { status: 409 });
    }

    // 3. Check if caller is a Customer
    const myCustomerRows = await db
      .select({
        id: customers.id,
        customerName: customers.customerName,
        companyName: customers.companyName,
        email: customers.email,
      })
      .from(customers)
      .where(portalCustomerForUser(user.id));

    const isCustomer = myCustomerRows.length > 0;
    let callerDisplayName = "You";
    const isCustomerEscalation = isCustomer;

    if (isCustomer) {
      // Verify customer is linked to this specific task
      const myCustomerIds = myCustomerRows.map((c) => c.id);
      const link = await db
        .select({ customerId: taskCustomers.customerId })
        .from(taskCustomers)
        .where(
          and(
            eq(taskCustomers.taskId, taskId),
            inArray(taskCustomers.customerId, myCustomerIds)
          )
        )
        .limit(1);

      if (link.length === 0) {
        return NextResponse.json(
          { ok: false, error: "You do not have access to escalate this task" },
          { status: 403 }
        );
      }

      const activeCustomer = myCustomerRows.find((c) => c.id === link[0].customerId) ?? myCustomerRows[0];
      callerDisplayName = activeCustomer.customerName || activeCustomer.email || "Customer";
    } else {
      // Caller is a team member or collaborator: verify task access
      const hasAccess = await verifyCallerTaskAccess({
        taskId,
        userId: user.id,
        taskOrgId: targetOrgId,
        taskWorkspaceId: task.workspaceId,
      });

      if (!hasAccess) {
        return NextResponse.json(
          { ok: false, error: "You do not have access to escalate this task" },
          { status: 403 }
        );
      }

      const [callerProfile] = await db
        .select({ displayName: profiles.displayName, email: profiles.email })
        .from(profiles)
        .where(eq(profiles.userId, user.id))
        .limit(1);

      callerDisplayName = callerProfile?.displayName || callerProfile?.email?.split("@")[0] || "Team Member";
    }

    // Rate Limiting: max 5 escalations per user per task in 10 minutes
    const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);
    const recentEscalations = await db
      .select({ count: sql<number>`count(*)` })
      .from(taskEscalations)
      .where(
        and(
          eq(taskEscalations.taskId, taskId),
          eq(taskEscalations.escalatedByUserId, user.id),
          gt(taskEscalations.createdAt, tenMinutesAgo)
        )
      );

    if (Number(recentEscalations[0]?.count ?? 0) >= 5) {
      return NextResponse.json(
        { ok: false, error: "Rate limit exceeded. Please wait a few minutes before escalating again." },
        { status: 429 }
      );
    }

    // 4. Retrieve eligible recipients within boundary
    const eligibleRecipients = await getEligibleRecipients({
      taskId,
      targetOrgId,
      currentUserId: user.id,
      isCustomer,
    });

    if (eligibleRecipients.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: isCustomer
            ? "Project lead contact information not found for escalation"
            : "No eligible collaborator found for escalation on this tier",
        },
        { status: 400 }
      );
    }

    // 5. Select target recipient
    let selectedRecipient: TargetRecipientInfo | undefined;
    if (recipientUserId) {
      selectedRecipient = eligibleRecipients.find((r) => r.userId === recipientUserId);
      if (!selectedRecipient) {
        return NextResponse.json(
          { ok: false, error: "Selected recipient is not within your allowed escalation boundary" },
          { status: 400 }
        );
      }
    } else {
      selectedRecipient = eligibleRecipients[0];
    }

    // A collaborator's escalation stays inside its own organization: name that org, not the owner.
    const escalatorCtx = await getTaskRelationshipContext(db, taskId, user.id);
    const emailOrgId = isDelegateContext(escalatorCtx) ? escalatorCtx?.callerOrgId ?? null : targetOrgId;
    const orgRow = emailOrgId
      ? (
          await db
            .select({ name: organizations.name })
            .from(organizations)
            .where(eq(organizations.id, emailOrgId))
            .limit(1)
        )[0]
      : undefined;

    // 6. Dispatch email first or determine delivery
    let emailSent = false;
    try {
      const emailResult = await sendTaskEscalationEmail({
        recipientEmail: selectedRecipient.email,
        recipientName: selectedRecipient.name,
        escalatorName: callerDisplayName,
        organizationName: orgRow?.name ?? "TaskPilot",
        taskTitle: task.title,
        taskId: task.id,
        boardId: task.boardId,
        dueDate: task.dueDate ? task.dueDate.toISOString() : null,
        urgencyLevel,
        message,
        isCustomerEscalation,
        // Each recipient opens their own view: a collaborator organization's people (the escalator's
        // own team when it is a collaborator, or the organization below) open its projection.
        ...(isDelegateContext(escalatorCtx) || selectedRecipient.external
          ? { taskPath: delegatedBoardTaskHref(task.boardId, task.id) }
          : {}),
      });
      emailSent = emailResult.success;
    } catch (mailErr) {
      console.error("[Escalation] Failed to dispatch email:", mailErr);
      emailSent = false;
    }

    // 7. Insert escalation record with accurate status
    const [escalation] = await db
      .insert(taskEscalations)
      .values({
        taskId,
        orgId: targetOrgId,
        escalatedByUserId: user.id,
        recipientUserId: selectedRecipient.userId,
        recipientEmail: selectedRecipient.email,
        urgencyLevel,
        message: message || null,
        status: emailSent ? "sent" : "failed",
      })
      .returning();

    // 8. Create in-app notification for recipient
    if (selectedRecipient.userId) {
      try {
        const urgencyTag = urgencyLevel ? `[${urgencyLevel.toUpperCase()}] ` : "";
        const notificationBody = message
          ? `${callerDisplayName} escalated "${task.title}": "${message}"`
          : `${callerDisplayName} escalated "${task.title}" (${urgencyLevel} priority).`;

        await db.insert(notifications).values({
          recipientUserId: selectedRecipient.userId,
          type: "task_escalation",
          title: `🚨 ${urgencyTag}Task Escalated: ${task.title}`,
          body: notificationBody,
          entityType: "task",
          entityId: task.id,
          meta: {
            boardId: task.boardId,
            taskId: task.id,
            tab: "escalate",
            ...(isDelegateContext(escalatorCtx) || selectedRecipient.external
              ? { href: `${delegatedBoardTaskHref(task.boardId, task.id)}&tab=escalate` }
              : {}),
            urgencyLevel,
            escalatedByName: callerDisplayName,
            message: message || null,
          },
        });
      } catch (notifErr) {
        console.error("[Escalation] Failed to create in-app notification:", notifErr);
      }
    }

    return NextResponse.json({
      ok: true,
      escalation: {
        id: escalation.id,
        taskId: escalation.taskId,
        urgencyLevel: escalation.urgencyLevel,
        message: escalation.message,
        recipientEmail: selectedRecipient.external ? "" : escalation.recipientEmail,
        recipientName: selectedRecipient.name,
        escalatorName: callerDisplayName,
        createdAt: escalation.createdAt.toISOString(),
      },
    });
  } catch (err) {
    console.error("[POST /api/tasks/[taskId]/escalate] error:", err);
    return NextResponse.json(
      { ok: false, error: "Failed to send escalation" },
      { status: 500 }
    );
  }
}

/**
 * GET /api/tasks/[taskId]/escalate
 */
export async function GET(req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { taskId } = await context.params;

    // 1. Fetch task details
    const [task] = await db
      .select({
        id: tasks.id,
        orgId: tasks.orgId,
        workspaceId: tasks.workspaceId,
      })
      .from(tasks)
      .where(eq(tasks.id, taskId))
      .limit(1);

    if (!task) {
      return NextResponse.json({ ok: false, error: "Task not found" }, { status: 404 });
    }

    const targetOrgId = task.orgId ?? null;

    // 2. Check if caller is a Customer
    const myCustomerRows = await db
      .select({
        id: customers.id,
        customerName: customers.customerName,
      })
      .from(customers)
      .where(portalCustomerForUser(user.id));

    const isCustomer = myCustomerRows.length > 0;

    if (isCustomer) {
      // Verify customer is linked to this task
      const myCustomerIds = myCustomerRows.map((c) => c.id);
      const link = await db
        .select({ customerId: taskCustomers.customerId })
        .from(taskCustomers)
        .where(
          and(
            eq(taskCustomers.taskId, taskId),
            inArray(taskCustomers.customerId, myCustomerIds)
          )
        )
        .limit(1);

      if (link.length === 0) {
        return NextResponse.json(
          { ok: false, error: "You do not have access to this task" },
          { status: 403 }
        );
      }
    } else {
      // Caller is a team member or collaborator: verify task access
      const hasAccess = await verifyCallerTaskAccess({
        taskId,
        userId: user.id,
        taskOrgId: targetOrgId,
        taskWorkspaceId: task.workspaceId,
      });

      if (!hasAccess) {
        return NextResponse.json(
          { ok: false, error: "You do not have access to this task" },
          { status: 403 }
        );
      }
    }

    // 3. Fetch eligible recipients for this user
    const eligibleRecipients = await getEligibleRecipients({
      taskId,
      targetOrgId,
      currentUserId: user.id,
      isCustomer,
    });

    const shownRecipients = eligibleRecipients.map(forDisplay);
    const targetRecipient = shownRecipients[0] ?? null;

    // 4. Fetch all raw escalation rows for this task
    const rows = await db
      .select({
        id: taskEscalations.id,
        taskId: taskEscalations.taskId,
        escalatedByUserId: taskEscalations.escalatedByUserId,
        recipientUserId: taskEscalations.recipientUserId,
        recipientEmail: taskEscalations.recipientEmail,
        urgencyLevel: taskEscalations.urgencyLevel,
        message: taskEscalations.message,
        status: taskEscalations.status,
        createdAt: taskEscalations.createdAt,
      })
      .from(taskEscalations)
      .where(eq(taskEscalations.taskId, taskId))
      .orderBy(desc(taskEscalations.createdAt));

    // 5. Strict privacy filter using shared helper
    const visibleRows = filterEscalationsForViewer(rows, user.id);

    if (visibleRows.length === 0) {
      return NextResponse.json({
        ok: true,
        isCustomer,
        eligibleRecipients: shownRecipients,
        targetRecipient,
        escalations: [],
      });
    }

    const userIds = [
      ...new Set([...visibleRows.map((r) => r.escalatedByUserId), ...visibleRows.map((r) => r.recipientUserId)]),
    ];

    const profileRows = await db
      .select({
        userId: profiles.userId,
        displayName: profiles.displayName,
        email: profiles.email,
        avatarUrl: profiles.avatarUrl,
      })
      .from(profiles)
      .where(inArray(profiles.userId, userIds));

    const profileMap = new Map(profileRows.map((p) => [p.userId, p]));

    // The other organization's person (a recipient below the viewer's organization) is shown by
    // name only: no email, and no name derived from it.
    const viewerSeat = isCustomer ? null : await resolveViewerSeat(db, taskId, user.id);
    const ownOrgPeople = new Set(
      viewerSeat && viewerSeat.kind !== "customer"
        ? (
            await db
              .select({ userId: memberships.userId })
              .from(memberships)
              .where(and(eq(memberships.orgId, viewerSeat.orgId), inArray(memberships.userId, userIds)))
          ).map((m) => m.userId)
        : userIds
    );

    const escalations = visibleRows.map((r) => {
      const sender = profileMap.get(r.escalatedByUserId);
      const recipient = profileMap.get(r.recipientUserId);
      const sameOrg = ownOrgPeople.has(r.recipientUserId) || r.recipientUserId === user.id;
      return {
        id: r.id,
        taskId: r.taskId,
        urgencyLevel: r.urgencyLevel,
        message: r.message,
        recipientEmail: sameOrg ? r.recipientEmail : "",
        recipientName: recipient?.displayName || (sameOrg ? r.recipientEmail.split("@")[0] : "Collaborator contact"),
        recipientAvatarUrl: recipient?.avatarUrl ?? null,
        escalatorName:
          sender?.displayName ||
          (ownOrgPeople.has(r.escalatedByUserId) || r.escalatedByUserId === user.id ? sender?.email?.split("@")[0] : null) ||
          "Unknown",
        escalatorAvatarUrl: sender?.avatarUrl ?? null,
        createdAt: r.createdAt ? (typeof r.createdAt === "string" ? r.createdAt : r.createdAt.toISOString()) : new Date().toISOString(),
      };
    });

    return NextResponse.json({
      ok: true,
      isCustomer,
      eligibleRecipients: shownRecipients,
      targetRecipient,
      escalations,
    });
  } catch (err) {
    console.error("[GET /api/tasks/[taskId]/escalate] error:", err);
    return NextResponse.json(
      { ok: false, error: "Failed to fetch escalations" },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/data/store";
import {
  columns,
  customers,
  memberships,
  notifications,
  organizations,
  profiles,
  taskCollaborators,
  taskCustomers,
  taskEscalations,
  tasks,
} from "@/db/schema";
import { getServerUser } from "@/lib/auth";
import { isCollaboratorRole } from "@/lib/auth/roles";
import { portalCustomerForUser } from "@/lib/customers/portal";
import { sendTaskEscalationEmail } from "@/lib/email";

type RouteContext = {
  params: Promise<{ taskId: string }>;
};

const EscalateSchema = z.object({
  recipientUserId: z.string().uuid().optional().nullable(),
  urgencyLevel: z.enum(["urgent", "overdue", "blocker", "standard"]).default("urgent"),
  message: z.string().trim().max(1000).optional().nullable(),
});

export interface TargetRecipientInfo {
  userId: string;
  name: string;
  email: string;
  roleLabel: string;
  avatarUrl?: string | null;
}

/**
 * Computes all eligible escalation recipients for the given caller and task,
 * strictly adhering to tier boundaries:
 * - Customer: Can escalate to Org Owners and Admins (Project Leads) of the task-owning org.
 * - Tier 1 (Task Creator / Org Members): Can escalate to any Direct Collaborator assigned to the task.
 * - Tier 2 (Collaborator 1): Can escalate to any Sub-collaborator assigned to the task invited by them.
 * - Tier 3+ (Sub-collaborators): Can escalate to any Sub-collaborator assigned to the task invited by them.
 */
async function getEligibleRecipients({
  taskId,
  targetOrgId,
  currentUserId,
  isCustomer,
}: {
  taskId: string;
  targetOrgId: string;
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

  // Non-customer caller (Org member or Collaborator)
  const callerMembership = allOrgMemberships.find((m) => m.userId === currentUserId);
  const isCollab = Boolean(callerMembership && isCollaboratorRole(callerMembership.role));

  // Find all collaborators assigned to this task (excluding the caller)
  const taskCollabRows = await db
    .select({ userId: taskCollaborators.userId })
    .from(taskCollaborators)
    .where(eq(taskCollaborators.taskId, taskId));

  const taskCollabUserIds = taskCollabRows
    .map((r) => r.userId)
    .filter((id) => id !== currentUserId);

  if (taskCollabUserIds.length === 0) {
    return [];
  }

  const regularOrgMemberIds = new Set(
    allOrgMemberships
      .filter((m) => m.role === "owner" || m.role === "admin" || m.role === "member")
      .map((m) => m.userId)
  );

  const inviterMap = new Map<string, string>();
  for (const m of allOrgMemberships) {
    if (m.invitedByUserId) inviterMap.set(m.userId, m.invitedByUserId);
  }

  let eligibleUserIds: string[] = [];
  let roleLabel = "Direct Collaborator";

  if (!isCollab) {
    // Org Member / Creator (Tier 1): Can escalate to Direct Collaborators
    eligibleUserIds = taskCollabUserIds.filter((uid) => {
      const inviter = inviterMap.get(uid);
      if (inviter && !regularOrgMemberIds.has(inviter)) {
        return false;
      }
      return true;
    });
    roleLabel = "Direct Collaborator";
  } else {
    // Collaborator (Tier 2/3): Can escalate to Sub-collaborators invited by them
    eligibleUserIds = taskCollabUserIds.filter((uid) => {
      const inviter = inviterMap.get(uid);
      return inviter === currentUserId;
    });
    roleLabel = "Sub-collaborator";
  }

  if (eligibleUserIds.length === 0) {
    return [];
  }

  const collabProfiles = await db
    .select({
      userId: profiles.userId,
      displayName: profiles.displayName,
      email: profiles.email,
      avatarUrl: profiles.avatarUrl,
    })
    .from(profiles)
    .where(inArray(profiles.userId, eligibleUserIds));

  return collabProfiles
    .filter((p) => Boolean(p.email))
    .map((p) => ({
      userId: p.userId,
      name: p.displayName || p.email.split("@")[0],
      email: p.email,
      roleLabel,
      avatarUrl: p.avatarUrl ?? null,
    }));
}

/**
 * POST /api/tasks/[taskId]/escalate
 * Sends an escalation email adhering strictly to tier boundaries:
 * - Customer: Can escalate to the Original Task Creator / Project Lead (Org Owner/Admin).
 * - Contractor 1 (Main Owner/Creator): Can ONLY escalate to Direct Collaborators.
 * - Contractor 2 (Collaborator 1): Can ONLY escalate to Direct Sub-collaborators invited by them.
 * - Only uncompleted tasks can be escalated.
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
        boardId: tasks.boardId,
        columnId: tasks.columnId,
        delegatedFromTaskId: tasks.delegatedFromTaskId,
        delegatedFromOrgId: tasks.delegatedFromOrgId,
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

    const targetOrgId = task.delegatedFromOrgId ?? task.orgId ?? "";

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
          { ok: false, error: "Customer is not linked to this task to escalate" },
          { status: 403 }
        );
      }

      const activeCustomer = myCustomerRows.find((c) => c.id === link[0].customerId) ?? myCustomerRows[0];
      callerDisplayName = activeCustomer.customerName || activeCustomer.email || "Customer";
    } else {
      const [callerProfile] = await db
        .select({ displayName: profiles.displayName, email: profiles.email })
        .from(profiles)
        .where(eq(profiles.userId, user.id))
        .limit(1);

      callerDisplayName = callerProfile?.displayName || callerProfile?.email?.split("@")[0] || "Team Member";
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

    const [orgRow] = await db
      .select({ name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, targetOrgId))
      .limit(1);

    // 6. Insert escalation record
    const [escalation] = await db
      .insert(taskEscalations)
      .values({
        taskId,
        orgId: targetOrgId || null,
        escalatedByUserId: user.id,
        recipientUserId: selectedRecipient.userId,
        recipientEmail: selectedRecipient.email,
        urgencyLevel,
        message: message || null,
        status: "sent",
      })
      .returning();

    // 7. Dispatch email
    try {
      await sendTaskEscalationEmail({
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
      });
    } catch (mailErr) {
      console.error("[Escalation] Failed to dispatch email:", mailErr);
    }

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
        recipientEmail: escalation.recipientEmail,
        recipientName: selectedRecipient.name,
        escalatorName: callerDisplayName,
        createdAt: escalation.createdAt.toISOString(),
      },
    });
  } catch (err) {
    console.error("[POST /api/tasks/[taskId]/escalate] error:", err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to send escalation" },
      { status: 500 }
    );
  }
}

/**
 * GET /api/tasks/[taskId]/escalate
 * Fetches the escalation history and eligible recipient(s) for this task adhering strictly to tier boundaries:
 * - Customer: Can only see escalations between Customer and Task Creator/Project Lead.
 * - Collaborators (Tier 2, Tier 3, ...): Only see escalations where they are the sender OR the recipient.
 * - Org Members / Creator (Tier 1): Only see escalations between Customer <-> Creator and Creator <-> Contractor 1.
 */
export async function GET(req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { taskId } = await context.params;

    // 1. Fetch task details to get orgId
    const [task] = await db
      .select({
        id: tasks.id,
        orgId: tasks.orgId,
        delegatedFromOrgId: tasks.delegatedFromOrgId,
      })
      .from(tasks)
      .where(eq(tasks.id, taskId))
      .limit(1);

    if (!task) {
      return NextResponse.json({ ok: false, error: "Task not found" }, { status: 404 });
    }

    const targetOrgId = task.delegatedFromOrgId ?? task.orgId ?? "";

    // 2. Check if caller is a Customer
    const myCustomerRows = await db
      .select({
        id: customers.id,
        customerName: customers.customerName,
      })
      .from(customers)
      .where(portalCustomerForUser(user.id));

    const isCustomer = myCustomerRows.length > 0;

    // 3. Fetch eligible recipients for this user
    const eligibleRecipients = await getEligibleRecipients({
      taskId,
      targetOrgId,
      currentUserId: user.id,
      isCustomer,
    });

    const targetRecipient = eligibleRecipients[0] ?? null;

    // 4. Fetch all active memberships to filter visibility of past escalations
    const allOrgMemberships = await db
      .select({
        userId: memberships.userId,
        role: memberships.role,
      })
      .from(memberships)
      .where(and(eq(memberships.orgId, targetOrgId), eq(memberships.status, "active")));

    const callerMembership = allOrgMemberships.find((m) => m.userId === user.id);
    const isCollab = Boolean(callerMembership && isCollaboratorRole(callerMembership.role));

    const regularOrgMemberIds = new Set(
      allOrgMemberships
        .filter((m) => m.role === "owner" || m.role === "admin" || m.role === "member")
        .map((m) => m.userId)
    );

    // 5. Fetch all raw escalation rows for this task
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

    // 6. Strict privacy filter:
    // Escalation message history is strictly confidential and visible ONLY to the sender and recipient of the escalation.
    const visibleRows = rows.filter(
      (r) => r.escalatedByUserId === user.id || r.recipientUserId === user.id
    );

    if (visibleRows.length === 0) {
      return NextResponse.json({
        ok: true,
        isCustomer,
        eligibleRecipients,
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

    const escalations = visibleRows.map((r) => {
      const sender = profileMap.get(r.escalatedByUserId);
      const recipient = profileMap.get(r.recipientUserId);
      return {
        id: r.id,
        taskId: r.taskId,
        urgencyLevel: r.urgencyLevel,
        message: r.message,
        recipientEmail: r.recipientEmail,
        recipientName: recipient?.displayName || r.recipientEmail.split("@")[0],
        recipientAvatarUrl: recipient?.avatarUrl ?? null,
        escalatorName: sender?.displayName || sender?.email?.split("@")[0] || "Unknown",
        escalatorAvatarUrl: sender?.avatarUrl ?? null,
        createdAt: r.createdAt.toISOString(),
      };
    });

    return NextResponse.json({
      ok: true,
      isCustomer,
      eligibleRecipients,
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

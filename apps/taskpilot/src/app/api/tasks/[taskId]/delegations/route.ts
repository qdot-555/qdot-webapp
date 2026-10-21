import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { getServerUser } from "@/lib/auth";
import {
  createTaskDelegation,
  DELEGATION_MANAGER_ROLES,
  isUserAuthorizedInOrg,
  listPrivacyScopedDelegations,
  mapErrorCodeToStatus,
} from "@/lib/tasks/delegation-service";

const RouteParamsSchema = z.object({
  taskId: z.string().uuid(),
});

// New delegations always start pending; any client-sent status is ignored.
const CreateDelegationSchema = z.object({
  targetOrgId: z.string().uuid(),
  parentDelegationId: z.string().uuid().optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
});

import { and, eq, inArray, or } from "drizzle-orm";
import { organizations, orgDelegationLinks } from "@/db/schema";
import { getTaskRelationshipContext } from "@/lib/tasks/task-access";
import { listPendingTaskInvitations } from "@/lib/invitations/task-invitation";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ taskId: string }> }
) {
  try {
    const { taskId } = RouteParamsSchema.parse(await context.params);
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, code: "UNAUTHORIZED", error: "Unauthorized" }, { status: 401 });
    }

    const relCtx = await getTaskRelationshipContext(db, taskId, user.id);

    // Only callers who can open the task see its delegations (pending, declined and
    // revoked recipients use the incoming queue, not this list).
    if (!relCtx?.canViewTask) {
      return NextResponse.json({ ok: false, code: "TASK_NOT_FOUND", error: "Task not found" }, { status: 404 });
    }

    const result = await listPrivacyScopedDelegations(db, {
      taskId,
      actorUserId: user.id,
      context: relCtx,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, code: result.code, error: result.error },
        { status: mapErrorCodeToStatus(result.code) }
      );
    }

    // Delegating and terminating are for owners/admins of the caller's organization in this task.
    const isManager =
      relCtx.callerOrgId && relCtx.callerOrgRole !== "collaborator"
        ? await isUserAuthorizedInOrg(db, user.id, relCtx.callerOrgId, DELEGATION_MANAGER_ROLES)
        : false;

    // Partner candidates (the caller org's own approved links) only for people who may delegate.
    let candidateOrgs: Array<{ id: string; name: string }> = [];
    if (isManager && relCtx.callerOrgId) {
      const callerOrgId = relCtx.callerOrgId;
      try {
        const approvedLinks = await db
          .select({
            sourceOrgId: orgDelegationLinks.sourceOrgId,
            targetOrgId: orgDelegationLinks.targetOrgId,
          })
          .from(orgDelegationLinks)
          .where(
            and(
              or(
                eq(orgDelegationLinks.sourceOrgId, callerOrgId),
                eq(orgDelegationLinks.targetOrgId, callerOrgId)
              ),
              eq(orgDelegationLinks.status, "approved")
            )
          );

        const targetOrgIds = new Set<string>();
        for (const link of approvedLinks) {
          const otherId = link.sourceOrgId === callerOrgId ? link.targetOrgId : link.sourceOrgId;
          if (otherId && otherId !== relCtx.taskOwnerOrgId && otherId !== callerOrgId) {
            targetOrgIds.add(otherId);
          }
        }

        // Exclude orgs that already have active or pending delegations on this task
        for (const n of result.data) {
          if (n.status === "active" || n.status === "pending") {
            targetOrgIds.delete(n.delegatedToOrgId);
          }
        }

        if (targetOrgIds.size > 0) {
          candidateOrgs = await db
            .select({ id: organizations.id, name: organizations.name })
            .from(organizations)
            .where(inArray(organizations.id, Array.from(targetOrgIds)));
        }
      } catch {
        // Fallback gracefully if circle query fails
      }
    }

    // Email invitations this organization sent from the task, not yet answered (managers only).
    const pendingInvitations =
      isManager && relCtx.callerOrgId
        ? await listPendingTaskInvitations(db, { taskId, orgId: relCtx.callerOrgId }).catch(() => [])
        : [];

    return NextResponse.json({
      ok: true,
      delegations: result.data,
      pendingInvitations,
      relationship: relCtx.relationship,
      callerOrgId: relCtx.callerOrgId ?? null,
      canDelegate: Boolean(
        isManager &&
          (relCtx.relationship === "OWNER" ||
            relCtx.relationship === "DIRECT_DELEGATE" ||
            relCtx.relationship === "DOWNSTREAM_DELEGATE")
      ),
      canTerminate: Boolean(isManager && relCtx.relationship === "OWNER"),
      candidateOrgs,
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ ok: false, code: "INVALID_REQUEST", error: err.issues[0]?.message || "Invalid request" }, { status: 400 });
    }
    console.error("GET /api/tasks/[taskId]/delegations error:", err);
    return NextResponse.json({ ok: false, code: "INTERNAL_ERROR", error: "Internal server error" }, { status: 500 });
  }
}

import { createNotifications } from "@/lib/notifications/create";
import { tasks, memberships } from "@/db/schema";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ taskId: string }> }
) {
  try {
    const { taskId } = RouteParamsSchema.parse(await context.params);
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, code: "UNAUTHORIZED", error: "Unauthorized" }, { status: 401 });
    }

    const json = await req.json();
    const body = CreateDelegationSchema.parse(json);

    const result = await createTaskDelegation(db, {
      taskId,
      actorUserId: user.id,
      targetOrgId: body.targetOrgId,
      parentDelegationId: body.parentDelegationId ?? null,
      notes: body.notes ?? null,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, code: result.code, error: result.error },
        { status: mapErrorCodeToStatus(result.code) }
      );
    }

    // In-App Notification to the target organization's owners/admins, who can accept or decline
    try {
      const targetMembers = await db
        .select({ userId: memberships.userId })
        .from(memberships)
        .where(
          and(
            eq(memberships.orgId, body.targetOrgId),
            eq(memberships.status, "active"),
            inArray(memberships.role, DELEGATION_MANAGER_ROLES as ["owner", "admin"])
          )
        );

      if (targetMembers.length > 0) {
        const [delegatingOrg] = await db
          .select({ name: organizations.name })
          .from(organizations)
          .where(eq(organizations.id, result.data.delegatedByOrgId))
          .limit(1);

        const [task] = await db
          .select({ title: tasks.title, boardId: tasks.boardId })
          .from(tasks)
          .where(eq(tasks.id, taskId))
          .limit(1);

        const delegatingOrgName = delegatingOrg?.name ?? "A partner organization";
        const taskTitle = task?.title ?? "A task";

        await createNotifications(
          targetMembers.map((m) => ({
            recipientUserId: m.userId,
            type: "task_delegation",
            title: `Incoming Task Delegation from ${delegatingOrgName}`,
            body: `"${taskTitle}" has been delegated to your organization.`,
            entityType: "task",
            entityId: taskId,
            recipientKind: "member",
            meta: {
              taskId,
              boardId: task?.boardId,
              delegationId: result.data.id,
              delegatedByOrgId: result.data.delegatedByOrgId,
              delegatedToOrgId: body.targetOrgId,
              // A pending request is answered from the dashboard; the task opens once accepted.
              href: "/dashboard",
            },
          }))
        );
      }
    } catch (notifErr) {
      console.warn("[Delegations POST] Notification creation warning:", notifErr);
    }

    return NextResponse.json({ ok: true, delegation: result.data }, { status: 201 });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ ok: false, code: "INVALID_REQUEST", error: err.issues[0]?.message || "Invalid request" }, { status: 400 });
    }
    console.error("POST /api/tasks/[taskId]/delegations error:", err);
    return NextResponse.json({ ok: false, code: "INTERNAL_ERROR", error: "Internal server error" }, { status: 500 });
  }
}

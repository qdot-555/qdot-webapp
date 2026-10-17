import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { tasks, boards, columns, profiles } from "@/db/schema";
import { createNotifications } from "@/lib/notifications/create";
import { and, count, eq } from "drizzle-orm";
import { getServerUser, validateWorkspaceAccess, canWriteInWorkspace } from "@/lib/auth";
import { sendTaskCreatedEmail } from "@/lib/email";
import { recordDelegation } from "@/lib/delegation";
import { normalizeTaskAddMode } from "@/lib/board-task-add-mode";
import {
  notifyNewMentions,
  resolveAndValidateMentions,
  syncMentions,
} from "@/lib/mentions/server";
import { prepareRichText } from "@/lib/richtext/sanitize";
import { RICHTEXT_MAX_HTML, RICHTEXT_MAX_PLAIN } from "@/lib/richtext/feature";
import {
  loadCustomersForNotify,
  syncTaskCustomers,
  validateTaskCustomerIds,
} from "@/lib/tasks/customers";
import {
  syncTaskAssignees,
  validateTaskAssigneeIds,
} from "@/lib/tasks/assignees";
import {
  syncTaskCollaborators,
  validateTaskCollaboratorIds,
} from "@/lib/tasks/collaborators";
import { syncCrossOrgTaskDelegation } from "@/lib/tasks/cross-org-delegation";
import { TASK_ASSIGNEES } from "@/config/task-assignees";
import { logAuditEvent } from "@/lib/audit/log";

const prioritySchema = z.enum(["low", "medium", "high", "urgent"]);
const estimateMinutesSchema = z.number().int().min(0).max(60 * 24 * 365);

const recurrenceConfigSchema = z
  .object({
    interval: z.number().min(1).optional(),
    daysOfWeek: z.array(z.number().min(0).max(6)).optional(),
    dayOfMonth: z.union([z.number().min(1).max(31), z.literal("last")]).optional(),
    endDate: z.string().optional(),
    customCron: z.string().optional(),
  })
  .optional()
  .nullable();

const optionalUuid = z.preprocess(
  (val) => (val === "" || val === null ? undefined : val),
  z.string().uuid().optional()
);

const CreateBody = z.object({
  boardId: z.string().uuid(),
  orgId: optionalUuid,
  workspaceId: optionalUuid,
  columnId: z.string().uuid(),
  title: z.string().min(1).max(200),
  description: z.string().max(RICHTEXT_MAX_HTML).optional().nullable(),
  priority: prioritySchema.optional(),
  assigneeUserIds: z
    .array(z.string().uuid())
    .max(TASK_ASSIGNEES.maxPerTask)
    .optional()
    .default([]),
  collaboratorUserIds: z.array(z.string().min(1).max(255)).max(1, "A task can have at most 1 collaborator").optional().default([]),
  customerIds: z.array(z.string().uuid()).max(50).optional().default([]),
  dueDate: z.string().optional().nullable(),
  originalEstimateMinutes: estimateMinutesSchema.optional().nullable(),
  remainingEstimateMinutes: estimateMinutesSchema.optional().nullable(),
  recurrenceType: z.enum(["none", "daily", "weekly", "monthly", "custom", "minute"]).optional(),
  recurrenceConfig: recurrenceConfigSchema,
});

export async function POST(req: NextRequest) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const json = await req.json();
    const parsed = CreateBody.parse(json);
    const {
      boardId,
      orgId,
      workspaceId,
      columnId,
      title,
      description,
      priority,
      assigneeUserIds,
      collaboratorUserIds,
      customerIds,
      dueDate,
      originalEstimateMinutes,
      remainingEstimateMinutes,
      recurrenceType,
      recurrenceConfig,
    } = parsed;

    const uniqueAssigneeIds = [
      ...new Set(assigneeUserIds ?? []),
    ];

    const preparedDesc = prepareRichText(description, {
      maxPlain: RICHTEXT_MAX_PLAIN.description,
      required: false,
    });
    if (!preparedDesc.ok) {
      return NextResponse.json({ ok: false, error: preparedDesc.error }, { status: 400 });
    }
    const descriptionHtml = preparedDesc.html || null;

    const [boardRow] = await db
      .select({
        workspaceId: boards.workspaceId,
        orgId: boards.orgId,
        taskAddMode: boards.taskAddMode,
      })
      .from(boards)
      .where(eq(boards.id, boardId))
      .limit(1);
    if (!boardRow) {
      return NextResponse.json({ ok: false, error: "Board not found" }, { status: 404 });
    }
    const boardWorkspaceId = boardRow.workspaceId;
    if (!boardWorkspaceId) {
      return NextResponse.json({ ok: false, error: "Board has no associated workspace" }, { status: 400 });
    }

    const workspace = await validateWorkspaceAccess(user.id, boardWorkspaceId);
    if (!workspace) {
      return NextResponse.json({ ok: false, error: "Board not found" }, { status: 404 });
    }
    if (!canWriteInWorkspace(workspace.role)) {
      return NextResponse.json(
        { ok: false, error: "Insufficient permissions to create tasks in this workspace" },
        { status: 403 }
      );
    }

    if (normalizeTaskAddMode(boardRow.taskAddMode) === "none") {
      return NextResponse.json(
        { ok: false, error: "Task creation is disabled for this board" },
        { status: 403 }
      );
    }
    const effectiveOrgId = orgId ?? boardRow.orgId ?? null;
    const effectiveWorkspaceId = workspaceId ?? boardWorkspaceId ?? null;

    const [columnRow] = await db
      .select({ columnKind: columns.columnKind, boardId: columns.boardId })
      .from(columns)
      .where(eq(columns.id, columnId))
      .limit(1);
    if (!columnRow || columnRow.boardId !== boardId) {
      return NextResponse.json({ ok: false, error: "Column not found on this board" }, { status: 404 });
    }

    const customerError = await validateTaskCustomerIds(db, customerIds, boardWorkspaceId);
    if (customerError) {
      return NextResponse.json({ ok: false, error: customerError }, { status: 400 });
    }

    const assigneeError = await validateTaskAssigneeIds(db, uniqueAssigneeIds, {
      orgId: effectiveOrgId,
      workspaceId: effectiveWorkspaceId,
    });
    if (assigneeError) {
      return NextResponse.json({ ok: false, error: assigneeError }, { status: 400 });
    }

    const [{ c }] = await db
      .select({ c: count() })
      .from(tasks)
      .where(and(eq(tasks.boardId, boardId), eq(tasks.columnId, columnId)));

    const hasRecurrence = recurrenceType && recurrenceType !== "none";
    const normalizedOriginalEstimateMinutes = originalEstimateMinutes ?? null;
    const normalizedRemainingEstimateMinutes =
      remainingEstimateMinutes ?? normalizedOriginalEstimateMinutes;
    const now = new Date();
    const initialLastGenerated =
      hasRecurrence && dueDate ? new Date(dueDate) : hasRecurrence ? now : null;
    const inserted = await db
      .insert(tasks)
      .values({
        boardId,
        orgId: effectiveOrgId,
        workspaceId: effectiveWorkspaceId,
        columnId,
        title,
        description: descriptionHtml,
        priority: priority ?? "medium",
        dueDate: dueDate ? new Date(dueDate) : null,
        originalEstimateMinutes: normalizedOriginalEstimateMinutes,
        remainingEstimateMinutes: normalizedRemainingEstimateMinutes,
        completedAt: columnRow.columnKind === "done" ? now : null,
        position: Number(c),
        recurrenceType: hasRecurrence ? recurrenceType : null,
        recurrenceConfig: hasRecurrence ? (recurrenceConfig ?? {}) : null,
        recurrenceTemplateId: null,
        recurrenceLastGeneratedAt: initialLastGenerated,
      })
      .returning({
        id: tasks.id,
        title: tasks.title,
        description: tasks.description,
        columnId: tasks.columnId,
        position: tasks.position,
        priority: tasks.priority,
        dueDate: tasks.dueDate,
        originalEstimateMinutes: tasks.originalEstimateMinutes,
        remainingEstimateMinutes: tasks.remainingEstimateMinutes,
        recurrenceType: tasks.recurrenceType,
        recurrenceConfig: tasks.recurrenceConfig,
        recurrenceTemplateId: tasks.recurrenceTemplateId,
      });

    const task = inserted[0];

    if (task && customerIds.length > 0) {
      await syncTaskCustomers(db, task.id, customerIds);
    }

    if (task && uniqueAssigneeIds.length > 0) {
      await syncTaskAssignees(db, task.id, uniqueAssigneeIds);
    }

    if (task && collaboratorUserIds.length > 0) {
      await syncTaskCollaborators(db, task.id, collaboratorUserIds);
      if (effectiveOrgId) {
        try {
          await syncCrossOrgTaskDelegation(db, {
            sourceTaskId: task.id,
            sourceOrgId: effectiveOrgId,
            collaboratorUserIds,
            delegatorUserId: user.id,
          });
        } catch (delegationErr) {
          console.error("[Tasks] Cross-org delegation sync failed:", delegationErr);
        }
      }
    }

    if (hasRecurrence && recurrenceType === "minute" && task) {
      const [{ c: colCount }] = await db
        .select({ c: count() })
        .from(tasks)
        .where(and(eq(tasks.boardId, boardId), eq(tasks.columnId, columnId)));
      const firstInstanceDue = new Date(now.getTime() + 60000);
      const [instance] = await db
        .insert(tasks)
        .values({
          boardId,
          orgId: effectiveOrgId,
          workspaceId: effectiveWorkspaceId,
          columnId,
          title,
          description: descriptionHtml,
          priority: priority ?? "medium",
          dueDate: firstInstanceDue,
          originalEstimateMinutes: normalizedOriginalEstimateMinutes,
          remainingEstimateMinutes: normalizedRemainingEstimateMinutes,
          completedAt: null,
          position: Number(colCount),
          recurrenceType: null,
          recurrenceConfig: null,
          recurrenceTemplateId: task.id,
          recurrenceLastGeneratedAt: null,
        })
        .returning({ id: tasks.id });
      if (instance && customerIds.length > 0) {
        await syncTaskCustomers(db, instance.id, customerIds);
      }
      if (instance && uniqueAssigneeIds.length > 0) {
        await syncTaskAssignees(db, instance.id, uniqueAssigneeIds);
      }
      await db
        .update(tasks)
        .set({ recurrenceLastGeneratedAt: firstInstanceDue })
        .where(eq(tasks.id, task.id));
    }

    if (uniqueAssigneeIds.length > 0 && task) {
      recordDelegation(task.id, [], uniqueAssigneeIds, user.id).catch((err) =>
        console.error("[Tasks] Failed to record delegation history:", err)
      );
    }

    const allAssignedUserIds = Array.from(
      new Set([...uniqueAssigneeIds, ...collaboratorUserIds])
    ).filter((uid) => uid !== user.id);

    const notifRows: {
      recipientUserId: string;
      type: string;
      title: string;
      body: string | null;
      meta: { taskId: string; boardId: string };
      entityType: "task";
      entityId: string;
      recipientKind: "member" | "customer";
    }[] = allAssignedUserIds.map((assigneeId) => ({
      recipientUserId: assigneeId,
      type: "task_assigned",
      title: "Assigned to task",
      body: `You have been assigned to collaborate on "${title}"`,
      meta: { taskId: task.id, boardId },
      entityType: "task" as const,
      entityId: task.id,
      recipientKind: "member" as const,
    }));

    if (customerIds.length > 0 && task) {
      const custRows = await loadCustomersForNotify(db, customerIds);
      const [boardNameRow] = await db
        .select({ name: boards.name })
        .from(boards)
        .where(eq(boards.id, boardId))
        .limit(1);
      const [creatorProfile] = await db
        .select({ displayName: profiles.displayName })
        .from(profiles)
        .where(eq(profiles.userId, user.id))
        .limit(1);
      const creatorName = creatorProfile?.displayName ?? "Someone";
      const notifiedUserIds = new Set<string>();
      for (const cust of custRows) {
        if (cust.email) {
          sendTaskCreatedEmail({
            recipientEmail: cust.email,
            customerName: cust.customerName,
            taskTitle: title,
            creatorName,
            boardName: boardNameRow?.name,
          }).catch((err) => console.error("[Tasks] Failed to send task-created email:", err));
        }
        if (cust.userId && !notifiedUserIds.has(cust.userId)) {
          notifiedUserIds.add(cust.userId);
          notifRows.push({
            recipientUserId: cust.userId,
            type: "task_created",
            title: `Task created: ${title}`,
            body: null,
            meta: { taskId: task.id, boardId },
            entityType: "task",
            entityId: task.id,
            recipientKind: "customer",
          });
        }
      }
    }

    if (notifRows.length > 0) {
      await createNotifications(notifRows);
    }

    if (task && effectiveOrgId && descriptionHtml) {
      try {
        const resolved = await resolveAndValidateMentions(descriptionHtml, {
          orgId: effectiveOrgId,
          workspaceId: effectiveWorkspaceId,
          createdByUserId: user.id,
          taskId: task.id,
        });
        if (resolved.length > 0) {
          const newKeys = await db.transaction((tx) =>
            syncMentions(
              tx,
              {
                sourceType: "task_description",
                sourceId: task.id,
                taskId: task.id,
                orgId: effectiveOrgId,
                createdByUserId: user.id,
              },
              resolved
            )
          );
          await notifyNewMentions({
            resolved,
            newKeys,
            sourceType: "task_description",
            taskId: task.id,
            boardId,
            actorUserId: user.id,
            excludeUserIds: uniqueAssigneeIds,
          });
        }
      } catch (err) {
        console.error("[Tasks] Failed to sync description mentions:", err);
      }
    }

    if (task) {
      logAuditEvent({
        orgId: effectiveOrgId,
        workspaceId: effectiveWorkspaceId,
        actorUserId: user.id,
        action: "task.created",
        entityType: "task",
        entityId: task.id,
        meta: { title: task.title, boardId },
      }).catch(() => {});
    }

    return NextResponse.json({
      ok: true,
      task: task ? { ...task, assigneeUserIds: uniqueAssigneeIds } : task,
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
  }
}

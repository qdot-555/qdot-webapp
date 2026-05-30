import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { tasks, boards, columns, customers, profiles, notifications } from "@/db/schema";
import { and, asc, count, eq } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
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
  assigneeUserId: z.string().uuid().optional().nullable(),
  customerId: z.string().uuid().optional().nullable(),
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
      assigneeUserId,
      customerId,
      dueDate,
      originalEstimateMinutes,
      remainingEstimateMinutes,
      recurrenceType,
      recurrenceConfig,
    } = parsed;

    const preparedDesc = prepareRichText(description, {
      maxPlain: RICHTEXT_MAX_PLAIN.description,
      required: false,
    });
    if (!preparedDesc.ok) {
      return NextResponse.json({ ok: false, error: preparedDesc.error }, { status: 400 });
    }
    const descriptionHtml = preparedDesc.html || null;

    // Validate board exists and get workspaceId for customer validation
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
    if (normalizeTaskAddMode(boardRow.taskAddMode) === "none") {
      return NextResponse.json(
        { ok: false, error: "Task creation is disabled for this board" },
        { status: 403 }
      );
    }
    const boardWorkspaceId = boardRow.workspaceId;
    const effectiveOrgId = orgId ?? boardRow.orgId ?? null;
    const effectiveWorkspaceId = workspaceId ?? boardWorkspaceId ?? null;

    const [columnRow] = await db
      .select({ columnKind: columns.columnKind })
      .from(columns)
      .where(eq(columns.id, columnId))
      .limit(1);
    if (!columnRow) {
      return NextResponse.json({ ok: false, error: "Column not found" }, { status: 404 });
    }

    if (customerId) {
      const [cust] = await db
        .select({ id: customers.id, workspaceId: customers.workspaceId })
        .from(customers)
        .where(eq(customers.id, customerId))
        .limit(1);
      if (!cust || cust.workspaceId !== boardWorkspaceId) {
        return NextResponse.json(
          { ok: false, error: "Customer not found or does not belong to this board's workspace" },
          { status: 400 }
        );
      }
    }

    // position = end of the column
    const [{ c }] = await db
      .select({ c: count() })
      .from(tasks)
      .where(and(eq(tasks.boardId, boardId), eq(tasks.columnId, columnId)));

    const hasRecurrence =
      recurrenceType && recurrenceType !== "none";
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
        assigneeUserId: assigneeUserId ?? null,
        customerId: customerId ?? null,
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
        assigneeUserId: tasks.assigneeUserId,
        customerId: tasks.customerId,
        dueDate: tasks.dueDate,
        originalEstimateMinutes: tasks.originalEstimateMinutes,
        remainingEstimateMinutes: tasks.remainingEstimateMinutes,
        recurrenceType: tasks.recurrenceType,
        recurrenceConfig: tasks.recurrenceConfig,
        recurrenceTemplateId: tasks.recurrenceTemplateId,
      });

    const task = inserted[0];

    // For "minute" recurrence (testing): create first instance immediately so user sees 2 tasks
    if (hasRecurrence && recurrenceType === "minute" && task) {
      const [{ c: colCount }] = await db
        .select({ c: count() })
        .from(tasks)
        .where(and(eq(tasks.boardId, boardId), eq(tasks.columnId, columnId)));
      const firstInstanceDue = new Date(now.getTime() + 60000); // 1 minute from now
      await db.insert(tasks).values({
        boardId,
        orgId: effectiveOrgId,
        workspaceId: effectiveWorkspaceId,
        columnId,
        title,
        description: descriptionHtml,
        priority: priority ?? "medium",
        assigneeUserId: assigneeUserId ?? null,
        customerId: customerId ?? null,
        dueDate: firstInstanceDue,
        originalEstimateMinutes: normalizedOriginalEstimateMinutes,
        remainingEstimateMinutes: normalizedRemainingEstimateMinutes,
        completedAt: null,
        position: Number(colCount),
        recurrenceType: null,
        recurrenceConfig: null,
        recurrenceTemplateId: task.id,
        recurrenceLastGeneratedAt: null,
      });
      await db
        .update(tasks)
        .set({ recurrenceLastGeneratedAt: firstInstanceDue })
        .where(eq(tasks.id, task.id));
    }

    // Record delegation history if task was assigned on creation
    if (assigneeUserId && task) {
      recordDelegation(task.id, null, assigneeUserId, user.id).catch((err) =>
        console.error("[Tasks] Failed to record delegation history:", err)
      );
    }

    // Send email to customer when task is created (fire-and-forget, do not block)
    if (customerId && task) {
      const [cust] = await db
        .select({ email: customers.email, customerName: customers.customerName })
        .from(customers)
        .where(eq(customers.id, customerId))
        .limit(1);
      const [boardRow] = await db
        .select({ name: boards.name })
        .from(boards)
        .where(eq(boards.id, boardId))
        .limit(1);
      const [creatorProfile] = await db
        .select({ displayName: profiles.displayName })
        .from(profiles)
        .where(eq(profiles.userId, user.id))
        .limit(1);
      if (cust?.email) {
        sendTaskCreatedEmail({
          recipientEmail: cust.email,
          customerName: cust.customerName,
          taskTitle: title,
          creatorName: creatorProfile?.displayName ?? "Someone",
          boardName: boardRow?.name,
        }).catch((err) => console.error("[Tasks] Failed to send task-created email:", err));
      }
    }

    // Create in-app notifications (fire-and-forget, do not block)
    const createNotification = async (recipientUserId: string, title: string) => {
      try {
        await db.insert(notifications).values({
          recipientUserId,
          type: "task_created",
          title,
          body: null,
          meta: { taskId: task.id, boardId },
          entityType: "task",
          entityId: task.id,
        });
      } catch (err) {
        console.error("[Tasks] Failed to create notification:", err);
      }
    };
    if (assigneeUserId) {
      await createNotification(assigneeUserId, `Task created: ${title}`);
    }
    if (customerId) {
      const [cust] = await db
        .select({ userId: customers.userId })
        .from(customers)
        .where(eq(customers.id, customerId))
        .limit(1);
      if (cust?.userId) {
        await createNotification(cust.userId, `Task created: ${title}`);
      }
    }

    // Index + notify @mentions in the description (fire-and-forget)
    if (task && effectiveOrgId && descriptionHtml) {
      try {
        const resolved = await resolveAndValidateMentions(descriptionHtml, {
          orgId: effectiveOrgId,
          workspaceId: effectiveWorkspaceId,
          createdByUserId: user.id,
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
            excludeUserIds: assigneeUserId ? [assigneeUserId] : [],
          });
        }
      } catch (err) {
        console.error("[Tasks] Failed to sync description mentions:", err);
      }
    }

    return NextResponse.json({ ok: true, task });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
  }
}


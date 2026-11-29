import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { tasks, boards, columns, taskCustomers } from "@/db/schema";
import { and, count, eq, isNotNull, isNull } from "drizzle-orm";
import { sendTaskCreatedEmail } from "@/lib/email";
import { createNotifications } from "@/lib/notifications/create";
import { getDueOccurrence, isRecurrenceType, type RecurrenceConfig } from "@/lib/recurrence";
import { loadCustomersForNotify, syncTaskCustomers } from "@/lib/tasks/customers";
import {
  loadOwnerScopedAssigneeUserIds,
  syncTaskAssignees,
} from "@/lib/tasks/assignees";
import { isDoneColumnKind, pickDefaultBacklogColumn } from "@/lib/tasks/completion";

import { isCronAuthorized } from "@/lib/cron-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MINUTE_RECURRENCE_MAX_INSTANCES = 5;

type TemplateRow = typeof tasks.$inferSelect;

type GeneratedInstance = {
  instanceId: string;
  customerIds: string[];
  assigneeIds: string[];
};

/**
 * Vercel Cron: generates recurring task instances.
 * Runs daily at 00:00 UTC (see vercel.json); each run creates at most one instance per template,
 * for its most recent due occurrence.
 * Secured by CRON_SECRET bearer token.
 */
export async function GET(req: NextRequest) {
  if (!isCronAuthorized(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const templates = await db
    .select()
    .from(tasks)
    .where(and(isNotNull(tasks.recurrenceType), isNull(tasks.recurrenceTemplateId)));

  let created = 0;
  let errors = 0;

  for (const template of templates) {
    try {
      const generated = await generateDueInstance(template, now);
      if (!generated) continue;
      created++;
      await notifyInstanceCreated(template, generated);
    } catch (err) {
      errors++;
      console.error(`[Cron] Recurring task ${template.id} failed:`, err);
    }
  }

  return NextResponse.json({ ok: errors === 0, created, errors }, { status: errors > 0 ? 500 : 200 });
}

async function generateDueInstance(template: TemplateRow, now: Date): Promise<GeneratedInstance | null> {
  if (!isRecurrenceType(template.recurrenceType)) return null;
  const recurrenceType = template.recurrenceType;
  const config = (template.recurrenceConfig ?? {}) as RecurrenceConfig;
  const anchor = template.dueDate ?? template.createdAt;
  const previous = template.recurrenceLastGeneratedAt;
  const lastGenerated = previous ?? anchor;
  if (!lastGenerated) return null;

  // For "minute" type (testing): max 5 instances per template
  if (recurrenceType === "minute") {
    const [instanceCount] = await db
      .select({ c: count() })
      .from(tasks)
      .where(eq(tasks.recurrenceTemplateId, template.id));
    if (Number(instanceCount.c) >= MINUTE_RECURRENCE_MAX_INSTANCES) return null;
  }

  const next = getDueOccurrence(new Date(lastGenerated), recurrenceType, config, now, new Date(anchor));
  if (!next) return null;

  const boardColumns = await db
    .select({ id: columns.id, columnKind: columns.columnKind, position: columns.position })
    .from(columns)
    .where(eq(columns.boardId, template.boardId));
  if (boardColumns.length === 0) return null;
  const column = pickInstanceColumn(boardColumns, template.columnId);

  return db.transaction(async (tx) => {
    // Lock the template and re-check it so overlapping cron runs cannot create the same occurrence twice.
    const [locked] = await tx
      .select({ lastGeneratedAt: tasks.recurrenceLastGeneratedAt })
      .from(tasks)
      .where(eq(tasks.id, template.id))
      .for("update");
    if (!locked || (locked.lastGeneratedAt?.getTime() ?? null) !== (previous?.getTime() ?? null)) {
      return null;
    }

    const [{ c }] = await tx
      .select({ c: count() })
      .from(tasks)
      .where(and(eq(tasks.boardId, template.boardId), eq(tasks.columnId, column.id)));

    const [inserted] = await tx
      .insert(tasks)
      .values({
        boardId: template.boardId,
        orgId: template.orgId,
        workspaceId: template.workspaceId,
        columnId: column.id,
        title: template.title,
        description: template.description,
        priority: template.priority,
        dueDate: next,
        originalEstimateMinutes: template.originalEstimateMinutes,
        remainingEstimateMinutes: template.originalEstimateMinutes,
        completedAt: isDoneColumnKind(column.columnKind) ? now : null,
        position: Number(c),
        recurrenceType: null,
        recurrenceConfig: null,
        recurrenceTemplateId: template.id,
        recurrenceLastGeneratedAt: null,
      })
      .returning({ id: tasks.id });

    if (!inserted) return null;

    const templateCustomerLinks = await tx
      .select({ customerId: taskCustomers.customerId })
      .from(taskCustomers)
      .where(eq(taskCustomers.taskId, template.id));
    const customerIds = templateCustomerLinks.map((r) => r.customerId);
    if (customerIds.length > 0) {
      await syncTaskCustomers(tx, inserted.id, customerIds);
    }

    // Only the owner org's own assignees carry over; delegate teams belong to the template's delegations.
    const assigneeIds = await loadOwnerScopedAssigneeUserIds(tx, template.id, template.orgId ?? null);
    if (assigneeIds.length > 0) {
      await syncTaskAssignees(tx, inserted.id, assigneeIds);
    }

    await tx
      .update(tasks)
      .set({ recurrenceLastGeneratedAt: next })
      .where(eq(tasks.id, template.id));

    return { instanceId: inserted.id, customerIds, assigneeIds };
  });
}

/** Keep the template's column, unless it has been completed: new work never starts in Done. */
function pickInstanceColumn<T extends { id: string; columnKind: string; position: number }>(
  boardColumns: T[],
  templateColumnId: string
): T {
  const current = boardColumns.find((col) => col.id === templateColumnId);
  if (current && !isDoneColumnKind(current.columnKind)) return current;
  const open = boardColumns
    .filter((col) => !isDoneColumnKind(col.columnKind))
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  return pickDefaultBacklogColumn(boardColumns) ?? open[0] ?? current ?? boardColumns[0];
}

async function notifyInstanceCreated(template: TemplateRow, generated: GeneratedInstance): Promise<void> {
  const { instanceId, customerIds, assigneeIds } = generated;
  try {
    // Notifications (insert + async Web Push via after())
    const notifRows: {
      recipientUserId: string;
      type: string;
      title: string;
      body: null;
      meta: { taskId: string; boardId: string };
      entityType: "task";
      entityId: string;
      recipientKind: "member" | "customer";
    }[] = assigneeIds.map((assigneeId) => ({
      recipientUserId: assigneeId,
      type: "task_created",
      title: `Task created: ${template.title}`,
      body: null,
      meta: { taskId: instanceId, boardId: template.boardId },
      entityType: "task" as const,
      entityId: instanceId,
      recipientKind: "member" as const,
    }));

    if (customerIds.length > 0) {
      const custRows = await loadCustomersForNotify(db, customerIds);
      const [boardRow] = await db
        .select({ name: boards.name })
        .from(boards)
        .where(eq(boards.id, template.boardId))
        .limit(1);
      const notifiedUserIds = new Set<string>();
      for (const cust of custRows) {
        if (cust.userId && !notifiedUserIds.has(cust.userId)) {
          notifiedUserIds.add(cust.userId);
          notifRows.push({
            recipientUserId: cust.userId,
            type: "task_created",
            title: `Task created: ${template.title}`,
            body: null,
            meta: { taskId: instanceId, boardId: template.boardId },
            entityType: "task",
            entityId: instanceId,
            recipientKind: "customer",
          });
        }
        if (cust.email) {
          sendTaskCreatedEmail({
            recipientEmail: cust.email,
            customerName: cust.customerName,
            taskTitle: template.title,
            creatorName: "TaskPilot",
            boardName: boardRow?.name ?? "Board",
          }).catch((err) => console.error("[Cron] Failed to send email:", err));
        }
      }
    }

    if (notifRows.length > 0) {
      await createNotifications(notifRows);
    }
  } catch (err) {
    // The instance already exists; a notification failure must not fail the run or retry generation.
    console.error(`[Cron] Notifications for recurring instance ${instanceId} failed:`, err);
  }
}

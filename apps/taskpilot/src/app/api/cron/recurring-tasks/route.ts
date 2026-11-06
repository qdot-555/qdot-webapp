import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { tasks, boards, taskCustomers } from "@/db/schema";
import { and, count, eq, isNotNull, isNull } from "drizzle-orm";
import { sendTaskCreatedEmail } from "@/lib/email";
import { createNotifications } from "@/lib/notifications/create";
import {
  getNextOccurrence,
  isOccurrenceDue,
  type RecurrenceConfig,
  type RecurrenceType,
} from "@/lib/recurrence";
import { loadCustomersForNotify, syncTaskCustomers } from "@/lib/tasks/customers";
import {
  loadOwnerScopedAssigneeUserIds,
  syncTaskAssignees,
} from "@/lib/tasks/assignees";

import { isCronAuthorized } from "@/lib/cron-auth";

const MINUTE_RECURRENCE_MAX_INSTANCES = 5;

/**
 * Vercel Cron: generates recurring task instances.
 * Runs daily at midnight UTC (and every minute for "minute" type in testing).
 * Secured by CRON_SECRET bearer token.
 */
export async function GET(req: NextRequest) {
  if (!isCronAuthorized(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);

  const templates = await db
    .select()
    .from(tasks)
    .where(and(isNotNull(tasks.recurrenceType), isNull(tasks.recurrenceTemplateId)));

  let created = 0;

  for (const template of templates) {
    const recurrenceType = template.recurrenceType as RecurrenceType;
    const config = (template.recurrenceConfig ?? {}) as RecurrenceConfig;
    const lastGenerated = template.recurrenceLastGeneratedAt ?? template.dueDate ?? template.createdAt;
    if (!lastGenerated) continue;

    // For "minute" type (testing): max 5 instances per template
    if (recurrenceType === "minute") {
      const [instanceCount] = await db
        .select({ c: count() })
        .from(tasks)
        .where(eq(tasks.recurrenceTemplateId, template.id));
      if (Number(instanceCount.c) >= MINUTE_RECURRENCE_MAX_INSTANCES) continue;
    }

    const refDate = recurrenceType === "minute" ? now : today;
    const lastDate = lastGenerated instanceof Date ? lastGenerated : new Date(lastGenerated);
    const next = getNextOccurrence(lastDate, recurrenceType, config, refDate);

    if (!next || !isOccurrenceDue(next, refDate, recurrenceType)) continue;

    // Get position at end of column
    const [{ c }] = await db
      .select({ c: count() })
      .from(tasks)
      .where(and(eq(tasks.boardId, template.boardId), eq(tasks.columnId, template.columnId)));

    const [inserted] = await db
      .insert(tasks)
      .values({
        boardId: template.boardId,
        orgId: template.orgId,
        workspaceId: template.workspaceId,
        columnId: template.columnId,
        title: template.title,
        description: template.description,
        priority: template.priority,
        dueDate: next,
        position: Number(c),
        recurrenceType: null,
        recurrenceConfig: null,
        recurrenceTemplateId: template.id,
        recurrenceLastGeneratedAt: null,
      })
      .returning({ id: tasks.id });

    if (!inserted) continue;

    const templateCustomerLinks = await db
      .select({ customerId: taskCustomers.customerId })
      .from(taskCustomers)
      .where(eq(taskCustomers.taskId, template.id));
    const templateCustomerIds = templateCustomerLinks.map((r) => r.customerId);
    if (templateCustomerIds.length > 0) {
      await syncTaskCustomers(db, inserted.id, templateCustomerIds);
    }

    // Only the owner org's own assignees carry over; delegate teams belong to the template's delegations.
    const templateAssigneeIds = await loadOwnerScopedAssigneeUserIds(db, template.id, template.orgId ?? null);
    if (templateAssigneeIds.length > 0) {
      await syncTaskAssignees(db, inserted.id, templateAssigneeIds);
    }

    await db
      .update(tasks)
      .set({ recurrenceLastGeneratedAt: next })
      .where(eq(tasks.id, template.id));

    created++;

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
    }[] = templateAssigneeIds.map((assigneeId) => ({
      recipientUserId: assigneeId,
      type: "task_created",
      title: `Task created: ${template.title}`,
      body: null,
      meta: { taskId: inserted.id, boardId: template.boardId },
      entityType: "task" as const,
      entityId: inserted.id,
      recipientKind: "member" as const,
    }));

    if (templateCustomerIds.length > 0) {
      const custRows = await loadCustomersForNotify(db, templateCustomerIds);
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
            meta: { taskId: inserted.id, boardId: template.boardId },
            entityType: "task",
            entityId: inserted.id,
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
  }

  return NextResponse.json({ ok: true, created });
}

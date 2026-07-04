import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { boards, columns, tasks } from "@/db/schema";
import { and, asc, count, eq, ne } from "drizzle-orm";
import { isTransitionAllowed } from "@/lib/workflow";
import { canWriteInWorkspace, getServerUser, validateWorkspaceAccess } from "@/lib/auth";
import { insertDelegationHistoryWithAttachments } from "@/lib/delegation";
import { buildDelegationRelatedChanges, getTaskSnapshotForDelegation } from "@/lib/delegation-related-changes";
import { insertDescriptionHistoryWithAttachments } from "@/lib/description-history";
import { isValidDelegationStagingPath } from "@/lib/delegation-storage";
import { isValidDescriptionStagingPath } from "@/lib/description-storage";
import {
  notifyNewMentions,
  resolveAndValidateMentions,
  syncMentions,
  type ResolvedMention,
} from "@/lib/mentions/server";
import { prepareRichText } from "@/lib/richtext/sanitize";
import { RICHTEXT_MAX_HTML, RICHTEXT_MAX_PLAIN } from "@/lib/richtext/feature";

const prioritySchema = z.enum(["low", "medium", "high", "urgent"]);
const estimateMinutesSchema = z.number().int().min(0).max(60 * 24 * 365);

const IdParams = z.object({ taskId: z.string().uuid() });

const delegationAttachmentSchema = z.object({
  storagePath: z.string().min(1).max(1024),
  fileName: z.string().min(1).max(512),
  sizeBytes: z.number().int().positive().max(10 * 1024 * 1024),
  contentType: z.string().max(200).optional().nullable(),
});

const UpdateBody = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().max(RICHTEXT_MAX_HTML).nullable().optional(),
  columnId: z.string().uuid().optional(),
  boardId: z.string().uuid().optional(),
  priority: prioritySchema.optional(),
  assigneeUserId: z.string().uuid().nullable().optional(),
  customerId: z.string().uuid().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  originalEstimateMinutes: estimateMinutesSchema.nullable().optional(),
  remainingEstimateMinutes: estimateMinutesSchema.nullable().optional(),
  delegationReason: z.string().max(2000).optional().nullable(),
  delegationAttachments: z.array(delegationAttachmentSchema).max(10).optional(),
  descriptionAttachments: z.array(delegationAttachmentSchema).max(10).optional(),
});

export async function PATCH(req: NextRequest, context: { params: Promise<{ taskId: string }> }) {
  try {
    const { taskId } = IdParams.parse(await context.params);
    const json = await req.json();
    const parsed = UpdateBody.parse(json);
    const {
      title,
      description,
      columnId,
      priority,
      assigneeUserId,
      customerId,
      dueDate,
      originalEstimateMinutes,
      remainingEstimateMinutes,
      delegationReason,
      delegationAttachments,
      descriptionAttachments = [],
    } = parsed;

    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const current = await db
      .select({
        boardId: tasks.boardId,
        columnId: tasks.columnId,
        assigneeUserId: tasks.assigneeUserId,
        workspaceId: tasks.workspaceId,
        orgId: tasks.orgId,
        description: tasks.description,
      })
      .from(tasks)
      .where(eq(tasks.id, taskId))
      .limit(1);
    if (current.length === 0) return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });

    const boardId = current[0].boardId as string;
    const taskWorkspaceId = current[0].workspaceId as string | null;
    const taskOrgId = current[0].orgId as string | null;

    let effectiveWorkspaceId = taskWorkspaceId;
    if (!effectiveWorkspaceId) {
      const [b] = await db.select({ workspaceId: boards.workspaceId }).from(boards).where(eq(boards.id, boardId)).limit(1);
      effectiveWorkspaceId = b?.workspaceId ?? null;
    }
    const workspaceSegment = effectiveWorkspaceId ?? "no-workspace";

    if (effectiveWorkspaceId) {
      const workspace = await validateWorkspaceAccess(user.id, effectiveWorkspaceId);
      if (!workspace) {
        return NextResponse.json({ ok: false, error: "Access denied" }, { status: 403 });
      }
      if (!canWriteInWorkspace(workspace.role)) {
        return NextResponse.json({ ok: false, error: "Insufficient permissions" }, { status: 403 });
      }
    }

    const fromColumnId = current[0].columnId as string;
    const toColumnId = columnId ?? fromColumnId;

    const [fromColumn, toColumn] = await Promise.all([
      db.select({ columnKind: columns.columnKind, boardId: columns.boardId }).from(columns).where(eq(columns.id, fromColumnId)).limit(1),
      db.select({ columnKind: columns.columnKind, boardId: columns.boardId }).from(columns).where(eq(columns.id, toColumnId)).limit(1),
    ]);

    if (!toColumn[0]) {
      return NextResponse.json({ ok: false, error: "Target column not found" }, { status: 400 });
    }
    if (toColumn[0].boardId !== boardId) {
      return NextResponse.json(
        { ok: false, error: "Column does not belong to this board" },
        { status: 400 }
      );
    }

    const fromColumnKind = fromColumn[0]?.columnKind ?? "active";
    const toColumnKind = toColumn[0]?.columnKind ?? "active";

    if (toColumnId !== fromColumnId) {
      const allowed = await isTransitionAllowed(boardId, fromColumnId, toColumnId);
      if (!allowed) {
        return NextResponse.json(
          { ok: false, error: "Workflow does not allow moving tasks from this column to the target column" },
          { status: 400 }
        );
      }
    }

    const oldAssignee = (current[0].assigneeUserId as string | null) ?? null;
    const assigneeChanged = assigneeUserId !== undefined && (assigneeUserId ?? null) !== oldAssignee;
    const newAssignee = assigneeUserId !== undefined ? (assigneeUserId ?? null) : oldAssignee;

    if (assigneeChanged) {
      if (newAssignee !== null) {
        const r = delegationReason != null ? String(delegationReason).trim() : "";
        if (!r) {
          return NextResponse.json(
            { ok: false, error: "Delegation reason is required when assigning or reassigning to a user" },
            { status: 400 }
          );
        }
      }
      const atts = delegationAttachments ?? [];
      for (const att of atts) {
        if (!isValidDelegationStagingPath(workspaceSegment, taskId, user.id, att.storagePath)) {
          return NextResponse.json({ ok: false, error: "Invalid delegation attachment path" }, { status: 400 });
        }
      }
    }

    function normalizeDescription(s: string | null | undefined): string {
      return s ?? "";
    }

    let sanitizedDescription: string | null | undefined = undefined;
    if (description !== undefined) {
      const preparedDesc = prepareRichText(description, {
        maxPlain: RICHTEXT_MAX_PLAIN.description,
        required: false,
      });
      if (!preparedDesc.ok) {
        return NextResponse.json({ ok: false, error: preparedDesc.error }, { status: 400 });
      }
      sanitizedDescription = preparedDesc.html || null;
    }

    const curDesc = normalizeDescription(current[0].description as string | null);
    const nextDesc =
      sanitizedDescription !== undefined ? normalizeDescription(sanitizedDescription) : curDesc;
    const textChanged = description !== undefined && curDesc !== nextDesc;
    const hasDescriptionAttachments = descriptionAttachments.length > 0;
    const shouldRecordDescriptionHistory = textChanged || hasDescriptionAttachments;

    if (shouldRecordDescriptionHistory) {
      for (const att of descriptionAttachments) {
        if (!isValidDescriptionStagingPath(workspaceSegment, taskId, user.id, att.storagePath)) {
          return NextResponse.json(
            { ok: false, error: "Invalid description attachment path" },
            { status: 400 }
          );
        }
      }
    }

    const updateData: {
      columnId: string;
      updatedAt: Date;
      title?: string;
      description?: string | null;
      priority?: "low" | "medium" | "high" | "urgent";
      assigneeUserId?: string | null;
      customerId?: string | null;
      dueDate?: Date | null;
      originalEstimateMinutes?: number | null;
      remainingEstimateMinutes?: number | null;
      completedAt?: Date | null;
    } = {
      columnId: toColumnId,
      updatedAt: new Date(),
    };
    if (title !== undefined) updateData.title = title;
    if (description !== undefined) updateData.description = sanitizedDescription ?? null;
    if (priority !== undefined) updateData.priority = priority;
    if (assigneeUserId !== undefined) updateData.assigneeUserId = assigneeUserId ?? null;
    if (customerId !== undefined) updateData.customerId = customerId ?? null;
    if (dueDate !== undefined) updateData.dueDate = dueDate ? new Date(dueDate) : null;
    if (originalEstimateMinutes !== undefined) {
      updateData.originalEstimateMinutes = originalEstimateMinutes ?? null;
    }
    if (remainingEstimateMinutes !== undefined) {
      updateData.remainingEstimateMinutes = remainingEstimateMinutes ?? null;
    }
    if (toColumnKind === "done" && fromColumnKind !== "done") {
      updateData.completedAt = new Date();
    } else if (toColumnKind !== "done" && fromColumnKind === "done") {
      updateData.completedAt = null;
    }

    let relatedChanges: Record<string, unknown> | null = null;
    if (assigneeChanged) {
      const snapshot = await getTaskSnapshotForDelegation(taskId);
      if (snapshot) {
        relatedChanges = await buildDelegationRelatedChanges(snapshot, parsed);
      }
    }

    const trimmedDelegationReason =
      delegationReason != null && String(delegationReason).trim().length > 0
        ? String(delegationReason).trim()
        : null;

    const shouldSyncDescriptionMentions = textChanged && Boolean(taskOrgId);
    const resolvedDescriptionMentions: ResolvedMention[] = shouldSyncDescriptionMentions
      ? await resolveAndValidateMentions(nextDesc, {
          orgId: taskOrgId!,
          workspaceId: effectiveWorkspaceId,
          createdByUserId: user.id,
        })
      : [];
    let newDescriptionMentionKeys = new Set<string>();

    const needsWriteTx = assigneeChanged || shouldRecordDescriptionHistory;

    if (needsWriteTx) {
      await db.transaction(async (tx) => {
        await tx.update(tasks).set(updateData).where(eq(tasks.id, taskId));
        if (assigneeChanged) {
          await insertDelegationHistoryWithAttachments(tx, {
            taskId,
            fromAssigneeUserId: oldAssignee,
            toAssigneeUserId: newAssignee,
            delegatedByUserId: user.id,
            reason: trimmedDelegationReason,
            relatedChanges,
            attachments: (delegationAttachments ?? []).map((a) => ({
              storagePath: a.storagePath,
              fileName: a.fileName,
              contentType: a.contentType ?? null,
              sizeBytes: a.sizeBytes,
            })),
          });
        }
        if (shouldRecordDescriptionHistory) {
          await insertDescriptionHistoryWithAttachments(tx, {
            taskId,
            editedByUserId: user.id,
            previousText: curDesc,
            nextText: nextDesc,
            attachments: descriptionAttachments.map((a) => ({
              storagePath: a.storagePath,
              fileName: a.fileName,
              contentType: a.contentType ?? null,
              sizeBytes: a.sizeBytes,
            })),
          });
        }
        if (shouldSyncDescriptionMentions) {
          newDescriptionMentionKeys = await syncMentions(
            tx,
            {
              sourceType: "task_description",
              sourceId: taskId,
              taskId,
              orgId: taskOrgId!,
              createdByUserId: user.id,
            },
            resolvedDescriptionMentions
          );
        }
      });
    } else {
      await db.update(tasks).set(updateData).where(eq(tasks.id, taskId));
    }

    if (newDescriptionMentionKeys.size > 0) {
      await notifyNewMentions({
        resolved: resolvedDescriptionMentions,
        newKeys: newDescriptionMentionKeys,
        sourceType: "task_description",
        taskId,
        boardId,
        actorUserId: user.id,
      });
    }

    if (toColumnId !== fromColumnId) {
      // Place at end of target column (exclude self so count is correct after update).
      const [{ c }] = await db
        .select({ c: count() })
        .from(tasks)
        .where(and(eq(tasks.columnId, toColumnId), ne(tasks.id, taskId)));
      await db.update(tasks).set({ position: Number(c) }).where(eq(tasks.id, taskId));

      const src = await db
        .select({ id: tasks.id })
        .from(tasks)
        .where(eq(tasks.columnId, fromColumnId))
        .orderBy(asc(tasks.position));
      for (let i = 0; i < src.length; i++) {
        await db.update(tasks).set({ position: i }).where(eq(tasks.id, src[i].id));
      }
    }

    return NextResponse.json({ ok: true, columnId: toColumnId });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
  }
}

export async function DELETE(_req: NextRequest, context: { params: Promise<{ taskId: string }> }) {
  try {
    const { taskId } = IdParams.parse(await context.params);

    const current = await db
      .select({ columnId: tasks.columnId })
      .from(tasks)
      .where(eq(tasks.id, taskId))
      .limit(1);
    if (current.length === 0) return NextResponse.json({ ok: true });
    const fromColumnId = current[0].columnId as string;

    await db.delete(tasks).where(eq(tasks.id, taskId));

    const rows = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(eq(tasks.columnId, fromColumnId))
      .orderBy(asc(tasks.position));
    for (let i = 0; i < rows.length; i++) {
      await db.update(tasks).set({ position: i }).where(eq(tasks.id, rows[i].id));
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
  }
}

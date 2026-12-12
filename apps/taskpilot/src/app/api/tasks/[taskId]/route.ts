import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { boards, columns, tasks, taskAssignees, memberships, invitations, contractorRoster, workspaces } from "@/db/schema";
import { and, asc, eq, isNotNull, inArray } from "drizzle-orm";
import { isTransitionAllowed } from "@/lib/workflow";
import { canWriteInWorkspace, getServerUser, validateWorkspaceAccess } from "@/lib/auth";
import {
  editableTaskFields,
  filterAssigneesForRelationship,
  getTaskRelationshipContext,
  validateAssigneesForRelationship,
  syncAssigneesForRelationship,
} from "@/lib/tasks/task-access";
import { loadTaskAssigneesByTaskIds } from "@/lib/tasks/assignees";
import { loadTaskDelegations } from "@/lib/tasks/delegation-tree";
import { lockTaskDelegations } from "@/lib/tasks/delegation-service";
import { DELEGATED_BOARD_LABEL, isDelegateContext, loadUpstreamCustomer } from "@/lib/tasks/collaboration-display";
import { getTaskAccessContext } from "@/lib/worklog/server";
import { insertDelegationHistoryWithAttachments } from "@/lib/delegation";
import { buildDelegationRelatedChanges, getTaskSnapshotForDelegation } from "@/lib/delegation-related-changes";
import { insertDescriptionHistoryWithAttachments } from "@/lib/description-history";
import { isValidDelegationStagingPath } from "@/lib/delegation-storage";
import { isValidDescriptionStagingPath } from "@/lib/description-storage";
import { resolveAttachmentForCommit } from "@/lib/storage/commit";
import type { ResolvedAttachmentRow } from "@/lib/storage/commit";
import type { StorageScope } from "@/lib/storage/types";
import {
  notifyNewMentions,
  resolveAndValidateMentions,
  syncMentions,
  type ResolvedMention,
} from "@/lib/mentions/server";
import { prepareRichText } from "@/lib/richtext/sanitize";
import { RICHTEXT_MAX_HTML, RICHTEXT_MAX_PLAIN } from "@/lib/richtext/feature";
import {
  assertStatusChangeAllowed,
  formatDbError,
  lockBoard,
  reindexAfterColumnChange,
  TaskStatusChangeError,
} from "@/lib/tasks/move";
import { completedAtForTransition } from "@/lib/tasks/completion";
import { TASK_PATCH_BOARD_ID_ERROR, taskPatchRejectsBoardId } from "@/lib/tasks/relocate-policy";
import { syncTaskCustomers, validateTaskCustomerIds, loadTaskCustomersByTaskIds } from "@/lib/tasks/customers";
import {
  deleteExplorerEntriesForTask,
  indexAttachmentsAfterCommit,
  syncExplorerForTaskCustomers,
} from "@/lib/files/index-writer";
import {
  assigneeSetsEqual,
  diffAssignees,
  syncTaskAssignees,
  validateTaskAssigneeIds,
} from "@/lib/tasks/assignees";
import { createNotifications } from "@/lib/notifications/create";
import { TASK_ASSIGNEES } from "@/config/task-assignees";
import { logAuditEvent } from "@/lib/audit/log";
import { collaborationDeleteBlock } from "@/lib/tasks/collaboration-delete-guards";
import { recordCollaborationColumnChange, recordCollaborationEdits } from "@/lib/tasks/collaboration-history";
import { recordSharedFieldChange } from "@/lib/tasks/collaboration-updates";
import {
  readBoundedJson,
  RequestBodyTooLargeError,
} from "@/lib/http/bounded-body";

const prioritySchema = z.enum(["low", "medium", "high", "urgent"]);
const estimateMinutesSchema = z.number().int().min(0).max(60 * 24 * 365);
const dueDateSchema = z.string().refine((value) => {
  if (value === "") return true;
  const datePart = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return false;
  const calendarDate = new Date(`${datePart}T00:00:00.000Z`);
  if (
    !Number.isFinite(calendarDate.getTime()) ||
    calendarDate.toISOString().slice(0, 10) !== datePart
  ) {
    return false;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return true;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
    return false;
  }
  return Number.isFinite(Date.parse(value));
}, "Invalid due date");

/** The caller's access to the task (its delegation, or a field it is changing) changed or ended while the request was in flight. */
class AssigneeScopeChangedError extends Error {
  constructor() {
    super("Your access to this task changed; reload it and try again");
  }
}

/** Assignee ids in the caller's own scope; every row for tasks without an owning organization. */
async function loadScopedAssigneeUserIds(
  executor: Parameters<typeof loadTaskAssigneesByTaskIds>[0],
  taskId: string,
  ctx: Awaited<ReturnType<typeof getTaskRelationshipContext>>
): Promise<string[]> {
  const rows = (await loadTaskAssigneesByTaskIds(executor, [taskId])).get(taskId) ?? [];
  return (ctx ? filterAssigneesForRelationship(rows, ctx) : rows).map((a) => a.userId);
}

const IdParams = z.object({ taskId: z.string().uuid() });

const delegationAttachmentSchema = z.object({
  stagingToken: z.string().min(1).max(4096).optional(),
  // null when provider is Google Drive (client may send null explicitly)
  storagePath: z.string().min(1).max(1024).nullish(),
  fileName: z.string().min(1).max(512),
  sizeBytes: z.number().int().positive().max(10 * 1024 * 1024),
  contentType: z.string().max(200).optional().nullable(),
}).refine((v) => Boolean(v.stagingToken || v.storagePath), {
  message: "stagingToken or storagePath required",
});

const UpdateBody = z
  .object({
    title: z.string().min(1).max(200).optional(),
    description: z.string().max(RICHTEXT_MAX_HTML).nullable().optional(),
    columnId: z.string().uuid().optional(),
    boardId: z.string().uuid().optional(),
    priority: prioritySchema.optional(),
    assigneeUserIds: z.array(z.string().uuid()).max(TASK_ASSIGNEES.maxPerTask).optional(),
    customerIds: z.array(z.string().uuid()).max(50).optional(),
    collaboratorUserIds: z.array(z.string().min(1).max(255)).max(1, "A task can have at most 1 collaborator").optional(),
    dueDate: dueDateSchema.nullable().optional(),
    originalEstimateMinutes: estimateMinutesSchema.nullable().optional(),
    remainingEstimateMinutes: estimateMinutesSchema.nullable().optional(),
    delegationReason: z.string().max(2000).optional().nullable(),
    delegationAttachments: z.array(delegationAttachmentSchema).max(10).optional(),
    descriptionAttachments: z.array(delegationAttachmentSchema).max(10).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.boardId !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["boardId"],
        message: TASK_PATCH_BOARD_ID_ERROR,
      });
    }
  });

export async function PATCH(req: NextRequest, context: { params: Promise<{ taskId: string }> }) {
  try {
    const { taskId } = IdParams.parse(await context.params);
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    let json: unknown;
    try {
      json = await readBoundedJson(req, 2 * 1024 * 1024);
    } catch (error) {
      return NextResponse.json(
        {
          ok: false,
          error:
            error instanceof RequestBodyTooLargeError
              ? "Request body is too large"
              : "Invalid JSON",
        },
        { status: error instanceof RequestBodyTooLargeError ? 413 : 400 }
      );
    }
    if (json && typeof json === "object" && taskPatchRejectsBoardId(json as { boardId?: unknown })) {
      return NextResponse.json({ ok: false, error: TASK_PATCH_BOARD_ID_ERROR }, { status: 400 });
    }
    if (
      json &&
      typeof json === "object" &&
      "collaboratorUserIds" in json &&
      (json as { collaboratorUserIds?: unknown }).collaboratorUserIds !== undefined
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Task collaborators are deprecated. Task collaboration is now organization-based; please use task_delegations.",
        },
        { status: 400 }
      );
    }
    const bodyParse = UpdateBody.safeParse(json);
    if (!bodyParse.success) {
      return NextResponse.json(
        {
          ok: false,
          error: bodyParse.error.issues[0]?.message ?? "Invalid task update",
        },
        { status: 400 }
      );
    }
    const parsed = bodyParse.data;
    const {
      title,
      description,
      columnId,
      priority,
      assigneeUserIds,
      customerIds,
      collaboratorUserIds,
      dueDate,
      originalEstimateMinutes,
      remainingEstimateMinutes,
      delegationReason,
      delegationAttachments,
      descriptionAttachments = [],
    } = parsed;

    const current = await db
      .select({
        title: tasks.title,
        boardId: tasks.boardId,
        columnId: tasks.columnId,
        workspaceId: tasks.workspaceId,
        orgId: tasks.orgId,
        description: tasks.description,
        completedAt: tasks.completedAt,
        priority: tasks.priority,
        dueDate: tasks.dueDate,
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

    // One field policy for every caller, decided on the server before anything is written:
    // a request that carries any field the caller may not change is rejected whole.
    const requestedFields = Object.entries(parsed)
      .filter(([, value]) => value !== undefined)
      .map(([key]) => key);
    const relCtx = taskOrgId ? await getTaskRelationshipContext(db, taskId, user.id) : null;
    if (taskOrgId) {
      if (!relCtx?.canViewTask) {
        return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
      }
      const editable = editableTaskFields(relCtx);
      if (editable.size === 0) {
        return NextResponse.json({ ok: false, error: "Insufficient permissions" }, { status: 403 });
      }
      const forbidden = requestedFields.filter((field) => !editable.has(field));
      if (forbidden.length > 0) {
        return NextResponse.json(
          { ok: false, error: `You cannot modify: ${forbidden.join(", ")}` },
          { status: 403 }
        );
      }
    } else if (effectiveWorkspaceId) {
      // Tasks without an owning organization (personal workspaces): the workspace role decides.
      const workspace = await validateWorkspaceAccess(user.id, effectiveWorkspaceId);
      if (!workspace) {
        return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
      }
      if (!canWriteInWorkspace(workspace.role)) {
        return NextResponse.json({ ok: false, error: "Insufficient permissions" }, { status: 403 });
      }
    } else {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }

    const fromColumnId = current[0].columnId as string;
    const toColumnId = columnId ?? fromColumnId;

    const toColumn = await db
      .select({ boardId: columns.boardId })
      .from(columns)
      .where(eq(columns.id, toColumnId))
      .limit(1);

    if (!toColumn[0]) {
      return NextResponse.json({ ok: false, error: "Target column not found" }, { status: 400 });
    }
    if (toColumn[0].boardId !== boardId) {
      return NextResponse.json(
        { ok: false, error: "Column does not belong to this board" },
        { status: 400 }
      );
    }


    if (toColumnId !== fromColumnId) {
      const allowed = await isTransitionAllowed(boardId, fromColumnId, toColumnId);
      if (!allowed) {
        return NextResponse.json(
          { ok: false, error: "Workflow does not allow moving tasks from this column to the target column" },
          { status: 400 }
        );
      }
    }

    // Each organization manages only its own assignees: the request, the diff, the history
    // entry and the notifications are all within the caller's scope (all rows for orgless tasks).
    const oldAssigneeIds = await loadScopedAssigneeUserIds(db, taskId, relCtx);
    let nextAssigneeIds =
      assigneeUserIds !== undefined ? [...new Set(assigneeUserIds)] : oldAssigneeIds;
    let assigneesChanged =
      assigneeUserIds !== undefined && !assigneeSetsEqual(oldAssigneeIds, nextAssigneeIds);
    const { added: addedAssignees } = assigneesChanged
      ? diffAssignees(oldAssigneeIds, nextAssigneeIds)
      : { added: [] as string[] };

    if (assigneesChanged) {
      const relCtx = await getTaskRelationshipContext(db, taskId, user.id);
      if (!relCtx) {
        return NextResponse.json({ ok: false, error: "Task relationship context not found" }, { status: 403 });
      }
      const assigneeError = await validateAssigneesForRelationship(db, nextAssigneeIds, relCtx);
      if (assigneeError) {
        return NextResponse.json({ ok: false, error: assigneeError }, { status: 400 });
      }

      const atts = delegationAttachments ?? [];
      for (const att of atts) {
        if (att.stagingToken) continue;
        if (!att.storagePath || !isValidDelegationStagingPath(workspaceSegment, taskId, user.id, att.storagePath)) {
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
        if (att.stagingToken) continue;
        if (!att.storagePath || !isValidDescriptionStagingPath(workspaceSegment, taskId, user.id, att.storagePath)) {
          return NextResponse.json(
            { ok: false, error: "Invalid description attachment path" },
            { status: 400 }
          );
        }
      }
    }

    const storageScope: StorageScope = {
      orgId: taskOrgId,
      workspaceId: effectiveWorkspaceId ?? "",
      boardId,
      taskId,
      kind: "description",
      uploaderUserId: user.id,
    };

    const resolvedDelegationAttachments: ResolvedAttachmentRow[] = [];
    if (assigneesChanged) {
      for (const att of delegationAttachments ?? []) {
        const resolved = await resolveAttachmentForCommit({
          att,
          taskId,
          userId: user.id,
          kind: "delegation",
          workspaceSegment,
          scope: { ...storageScope, kind: "delegation" },
        });
        if (!resolved.ok) {
          return NextResponse.json({ ok: false, error: resolved.error }, { status: 400 });
        }
        resolvedDelegationAttachments.push(resolved.row);
      }
    }

    const resolvedDescriptionAttachments: ResolvedAttachmentRow[] = [];
    if (shouldRecordDescriptionHistory) {
      for (const att of descriptionAttachments) {
        const resolved = await resolveAttachmentForCommit({
          att,
          taskId,
          userId: user.id,
          kind: "description",
          workspaceSegment,
          scope: { ...storageScope, kind: "description" },
        });
        if (!resolved.ok) {
          return NextResponse.json({ ok: false, error: resolved.error }, { status: 400 });
        }
        resolvedDescriptionAttachments.push(resolved.row);
      }
    }

    if (customerIds !== undefined) {
      const existingByTask = await loadTaskCustomersByTaskIds(db, [taskId]);
      const customerError = await validateTaskCustomerIds(
        db,
        customerIds,
        effectiveWorkspaceId,
        { allowRemovedIds: (existingByTask.get(taskId) ?? []).map((c) => c.id) }
      );
      if (customerError) {
        return NextResponse.json({ ok: false, error: customerError }, { status: 400 });
      }
    }

    // The status is written only when the request carries one; a stale copy of the column
    // read above must never be written back (it would undo a concurrent move).
    const updateData: {
      columnId?: string;
      updatedAt: Date;
      title?: string;
      description?: string | null;
      priority?: "low" | "medium" | "high" | "urgent";
      dueDate?: Date | null;
      originalEstimateMinutes?: number | null;
      remainingEstimateMinutes?: number | null;
      completedAt?: Date | null;
    } = {
      updatedAt: new Date(),
    };
    if (columnId !== undefined) updateData.columnId = columnId;
    if (title !== undefined) updateData.title = title;
    if (description !== undefined) updateData.description = sanitizedDescription ?? null;
    if (priority !== undefined) updateData.priority = priority;
    if (dueDate !== undefined) updateData.dueDate = dueDate ? new Date(dueDate) : null;
    if (originalEstimateMinutes !== undefined) {
      updateData.originalEstimateMinutes = originalEstimateMinutes ?? null;
    }
    if (remainingEstimateMinutes !== undefined) {
      updateData.remainingEstimateMinutes = remainingEstimateMinutes ?? null;
    }

    let relatedChanges: Record<string, unknown> | null = null;
    if (assigneesChanged) {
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
          taskId,
        })
      : [];
    let newDescriptionMentionKeys = new Set<string>();

    // Every write to an organization's task goes through the transaction below, which re-checks
    // the caller under the task's delegation lock (a revocation cannot slip in before commit).
    const needsWriteTx =
      Boolean(taskOrgId) ||
      columnId !== undefined ||
      assigneesChanged ||
      shouldRecordDescriptionHistory ||
      customerIds !== undefined;

    let statusFromColumnId = fromColumnId;
    let newDescriptionAttachmentIds: string[] = [];
    let newDelegationAttachmentIds: string[] = [];
    let customersSynced: string[] | undefined;

    if (needsWriteTx) {
      await db.transaction(async (tx) => {
        if (columnId !== undefined) {
          // Status changes serialize with board moves (the same board lock, taken first) and
          // are decided from the row as it is now, not as it was read before the transaction.
          await lockBoard(tx, boardId);
          const [locked] = await tx
            .select({ columnId: tasks.columnId, completedAt: tasks.completedAt })
            .from(tasks)
            .where(eq(tasks.id, taskId))
            .limit(1);
          if (!locked) throw new TaskStatusChangeError("Task not found");
          await assertStatusChangeAllowed(tx, boardId, locked.columnId, columnId);
          statusFromColumnId = locked.columnId;
          if (locked.columnId !== columnId) {
            const kinds = await tx
              .select({ id: columns.id, columnKind: columns.columnKind })
              .from(columns)
              .where(inArray(columns.id, [locked.columnId, columnId]));
            const kindById = new Map(kinds.map((k) => [k.id, k.columnKind]));
            updateData.completedAt = completedAtForTransition(
              kindById.get(locked.columnId),
              kindById.get(columnId),
              locked.completedAt
            );
          }
        }
        // The delegation lifecycle's lock (taken after the board lock — the order every path
        // uses). Under it the caller must still hold the same live relationship and every field
        // it is changing: a write cannot commit after a revocation of its delegation (or of an
        // ancestor edge) has committed, and a revocation waits for a write already under way.
        let lockedCtx: Awaited<ReturnType<typeof getTaskRelationshipContext>> = null;
        if (taskOrgId) {
          await lockTaskDelegations(tx, taskId);
          lockedCtx = await getTaskRelationshipContext(tx, taskId, user.id);
          const editableNow = editableTaskFields(lockedCtx);
          if (
            !lockedCtx?.canViewTask ||
            lockedCtx.relationship !== relCtx?.relationship ||
            lockedCtx.delegationId !== relCtx?.delegationId ||
            requestedFields.some((field) => !editableNow.has(field))
          ) {
            throw new AssigneeScopeChangedError();
          }
        }
        let txOldAssigneeIds = oldAssigneeIds;
        if (assigneesChanged) {
          txOldAssigneeIds = await loadScopedAssigneeUserIds(tx, taskId, lockedCtx);
        }
        await tx.update(tasks).set(updateData).where(eq(tasks.id, taskId));
        if (customerIds !== undefined) {
          await syncTaskCustomers(tx, taskId, customerIds);
          customersSynced = customerIds;
        }

        if (assigneesChanged) {
          const txRelCtx = await getTaskRelationshipContext(tx, taskId, user.id);
          if (!txRelCtx) {
            // Throwing rolls back the task update above; returning here used to commit it.
            throw new Error("Task relationship context not found");
          }
          await syncAssigneesForRelationship(tx, taskId, nextAssigneeIds, txRelCtx);
          if (assigneesChanged) {
            const del = await insertDelegationHistoryWithAttachments(tx, {
              taskId,
              fromAssigneeUserIds: txOldAssigneeIds,
              toAssigneeUserIds: nextAssigneeIds,
              delegatedByUserId: user.id,
              reason: trimmedDelegationReason,
              relatedChanges,
              attachments: resolvedDelegationAttachments.map((a) => ({
                storagePath: a.storagePath,
                storageProvider: a.storageProvider,
                storageConnectionId: a.storageConnectionId,
                externalFileId: a.externalFileId,
                externalUrl: a.externalUrl,
                checksum: a.checksum,
                fileName: a.fileName,
                contentType: a.contentType,
                sizeBytes: a.sizeBytes,
              })),
            });
            newDelegationAttachmentIds = del.attachmentIds;
          }
        }
        if (shouldRecordDescriptionHistory) {
          const desc = await insertDescriptionHistoryWithAttachments(tx, {
            taskId,
            editedByUserId: user.id,
            previousText: curDesc,
            nextText: nextDesc,
            attachments: resolvedDescriptionAttachments.map((a) => ({
              storagePath: a.storagePath,
              storageProvider: a.storageProvider,
              storageConnectionId: a.storageConnectionId,
              externalFileId: a.externalFileId,
              externalUrl: a.externalUrl,
              checksum: a.checksum,
              fileName: a.fileName,
              contentType: a.contentType,
              sizeBytes: a.sizeBytes,
            })),
          });
          newDescriptionAttachmentIds = desc.attachmentIds;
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

    try {
      if (newDescriptionAttachmentIds.length > 0) {
        await indexAttachmentsAfterCommit({
          taskId,
          kind: "description",
          attachmentIds: newDescriptionAttachmentIds,
        });
      }
      if (newDelegationAttachmentIds.length > 0) {
        await indexAttachmentsAfterCommit({
          taskId,
          kind: "delegation",
          attachmentIds: newDelegationAttachmentIds,
        });
      }
      if (customersSynced !== undefined) {
        await syncExplorerForTaskCustomers(taskId, customersSynced);
      }
    } catch (explorerErr) {
      console.error("[file-explorer] index after task update failed", explorerErr);
    }

    const removedAssigneeUserIds = assigneesChanged
      ? oldAssigneeIds.filter((uid) => !nextAssigneeIds.includes(uid) && uid !== user.id)
      : [];

    const activeAssigneeUserIds = new Set(
      assigneesChanged ? nextAssigneeIds : oldAssigneeIds
    );

    const allRemovedFromTask = removedAssigneeUserIds.filter((uid) => !activeAssigneeUserIds.has(uid));

    if (allRemovedFromTask.length > 0) {
      const taskTitle = title ?? current[0].title ?? "Task";
      const notifs = [];
      for (const uid of allRemovedFromTask) {
        notifs.push({
          recipientUserId: uid,
          type: "task_collaborator_removed",
          title: "Removed from task",
          body: `You have been removed from the task "${taskTitle}"`,
          recipientKind: "member" as const,
          meta: {
            taskId,
            boardId,
            orgId: taskOrgId ?? null,
          },
          entityType: "task",
          entityId: taskId,
        });
      }
      // The change is committed; a delivery failure must not turn the response into an error.
      await createNotifications(notifs).catch((err) =>
        console.error("[tasks] assignment notification failed", err)
      );
    }

    const previouslyOnTask = new Set(oldAssigneeIds);
    const addedAssigneeUserIds = assigneesChanged
      ? nextAssigneeIds.filter((uid) => !oldAssigneeIds.includes(uid) && uid !== user.id)
      : [];
    const allAddedToTask = addedAssigneeUserIds.filter((uid) => !previouslyOnTask.has(uid));

    if (allAddedToTask.length > 0) {
      const taskTitle = title ?? current[0].title ?? "Task";
      const notifs = [];
      for (const uid of allAddedToTask) {
        notifs.push({
          recipientUserId: uid,
          type: "task_assigned",
          title: "Assigned to task",
          body: `You have been assigned to collaborate on "${taskTitle}"`,
          recipientKind: "member" as const,
          meta: {
            taskId,
            boardId,
            orgId: taskOrgId ?? null,
          },
          entityType: "task",
          entityId: taskId,
        });
      }
      // The change is committed; a delivery failure must not turn the response into an error.
      await createNotifications(notifs).catch((err) =>
        console.error("[tasks] assignment notification failed", err)
      );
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


    if (columnId !== undefined && columnId !== statusFromColumnId) {
      await reindexAfterColumnChange({
        boardId,
        taskId,
        fromColumnId: statusFromColumnId,
        toColumnId: columnId,
      });
      await recordCollaborationColumnChange(db, { taskId, actorUserId: user.id, fromColumnId: statusFromColumnId, toColumnId: columnId });
    }
    await recordCollaborationEdits(db, {
      taskId,
      actorUserId: user.id,
      before: current[0],
      after: { title: updateData.title, description: updateData.description, priority: updateData.priority, dueDate: updateData.dueDate },
    });
    // Shared fields changed on a task with collaborations: highlighted for passing on.
    {
      const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
      const before = current[0];
      const changed: string[] = [];
      if (updateData.title !== undefined && updateData.title !== before.title) changed.push("title");
      if (updateData.description !== undefined && (updateData.description || null) !== (before.description || null)) changed.push("description");
      if (updateData.dueDate !== undefined && day(updateData.dueDate) !== day(before.dueDate)) changed.push("dueDate");
      if (updateData.priority !== undefined && updateData.priority !== before.priority) changed.push("priority");
      if (resolvedDescriptionAttachments.length > 0) changed.push("files");
      await recordSharedFieldChange(db, { taskId, actorUserId: user.id, fields: changed });
    }

    logAuditEvent({
      orgId: taskOrgId ?? null,
      workspaceId: taskWorkspaceId ?? null,
      actorUserId: user.id,
      action: "task.updated",
      entityType: "task",
      entityId: taskId,
      meta: { boardId, toColumnId },
    }).catch(() => {});

    // The status as stored now (a concurrent move may have changed it since this request read it).
    const [stored] = await db.select({ columnId: tasks.columnId }).from(tasks).where(eq(tasks.id, taskId)).limit(1);
    return NextResponse.json({ ok: true, columnId: stored?.columnId ?? toColumnId });
  } catch (e) {
    if (e instanceof AssigneeScopeChangedError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: 409 });
    }
    if (e instanceof TaskStatusChangeError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: 400 });
    }
    return NextResponse.json({ ok: false, error: formatDbError(e) }, { status: 400 });
  }
}

export async function DELETE(_req: NextRequest, context: { params: Promise<{ taskId: string }> }) {
  try {
    const { taskId } = IdParams.parse(await context.params);

    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const access = await getTaskAccessContext(taskId, user.id);
    if (!access) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }
    if (!canWriteInWorkspace(access.workspace?.role ?? "viewer")) {
      return NextResponse.json({ ok: false, error: "Insufficient permissions" }, { status: 403 });
    }

    const current = await db
      .select({ columnId: tasks.columnId })
      .from(tasks)
      .where(eq(tasks.id, taskId))
      .limit(1);
    if (current.length === 0) return NextResponse.json({ ok: true });
    const fromColumnId = current[0].columnId as string;

    const kept = await collaborationDeleteBlock(db, taskId);
    if (kept) return NextResponse.json({ ok: false, error: kept }, { status: 409 });

    try {
      await deleteExplorerEntriesForTask(taskId);
    } catch (explorerErr) {
      console.error("[file-explorer] teardown on task delete failed", explorerErr);
    }

    await db.delete(tasks).where(eq(tasks.id, taskId));

    const rows = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(eq(tasks.columnId, fromColumnId))
      .orderBy(asc(tasks.position));
    for (let i = 0; i < rows.length; i++) {
      await db.update(tasks).set({ position: i }).where(eq(tasks.id, rows[i].id));
    }

    logAuditEvent({
      orgId: access.task.orgId ?? null,
      workspaceId: access.task.workspaceId ?? null,
      actorUserId: user.id,
      action: "task.deleted",
      entityType: "task",
      entityId: taskId,
      meta: { columnId: fromColumnId },
    }).catch(() => {});

    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false, error: formatDbError(e) }, { status: 400 });
  }
}

/**
 * GET /api/tasks/[taskId]
 * Returns the complete privacy-scoped task details for authorized users
 * (either owner org members or active delegate org members).
 */
export async function GET(req: NextRequest, context: { params: Promise<{ taskId: string }> }) {
  try {
    const { taskId } = IdParams.parse(await context.params);

    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const preferredOrgId = req.nextUrl.searchParams.get("orgId") || undefined;
    const relCtx = await getTaskRelationshipContext(db, taskId, user.id, preferredOrgId);

    if (!relCtx || !relCtx.canViewTask) {
      return NextResponse.json({ ok: false, error: "Task not found or access denied" }, { status: 404 });
    }

    const [taskRow] = await db
      .select({
        id: tasks.id,
        title: tasks.title,
        description: tasks.description,
        priority: tasks.priority,
        dueDate: tasks.dueDate,
        originalEstimateMinutes: tasks.originalEstimateMinutes,
        remainingEstimateMinutes: tasks.remainingEstimateMinutes,
        completedAt: tasks.completedAt,
        position: tasks.position,
        columnId: tasks.columnId,
        boardId: tasks.boardId,
        orgId: tasks.orgId,
        workspaceId: tasks.workspaceId,
        createdAt: tasks.createdAt,
        updatedAt: tasks.updatedAt,
        boardName: boards.name,
        columnName: columns.name,
      })
      .from(tasks)
      .leftJoin(boards, eq(boards.id, tasks.boardId))
      .leftJoin(columns, eq(columns.id, tasks.columnId))
      .where(eq(tasks.id, taskId))
      .limit(1);

    if (!taskRow) {
      return NextResponse.json({ ok: false, error: "Task not found" }, { status: 404 });
    }

    // Load delegation tree to resolve immediate parent and children orgs
    const allDelegationNodes = await loadTaskDelegations(db, taskId);
    const callerOrgId = relCtx.callerOrgId;
    const isOwner = relCtx.relationship === "OWNER";

    // Immediate parent organization info (for delegates)
    let immediateParentOrgId: string | null = null;
    let immediateParentOrgName: string | null = null;
    let immediateParentWorkspaceName: string | null = null;

    // The caller's own incoming edge (never another edge of its org, never a fallback to the owner).
    const upstreamCustomer = await loadUpstreamCustomer(db, relCtx);
    if (!isOwner && callerOrgId) {
      const incomingNode = allDelegationNodes.find((n) => n.id === relCtx.delegationId);
      if (incomingNode) {
        immediateParentOrgId = incomingNode.delegatedByOrgId;
        immediateParentOrgName = upstreamCustomer?.name ?? null;
      }

      if (immediateParentOrgId) {
        const [ws] = await db
          .select({ name: workspaces.name })
          .from(workspaces)
          .where(eq(workspaces.orgId, immediateParentOrgId))
          .limit(1);
        immediateParentWorkspaceName = ws?.name || (immediateParentOrgName ? `${immediateParentOrgName} Workspace` : "Delegator Workspace");
      }
    }

    // Assignees: each organization sees only its own team (no other org's people, in any hop).
    let assignees: Array<{
      userId: string;
      displayName?: string | null;
      avatarUrl?: string | null;
      isUpstreamLocked?: boolean;
      sourceOrgName?: string | null;
    }> = [];

    try {
      const assigneeMap = await loadTaskAssigneesByTaskIds(db, [taskId]);
      assignees = filterAssigneesForRelationship(assigneeMap.get(taskId) || [], relCtx).map((a) => ({
        userId: a.userId,
        displayName: a.displayName,
        avatarUrl: a.avatarUrl,
        isUpstreamLocked: false,
        sourceOrgName: "My Team",
      }));
    } catch {
      // Graceful fallback
    }

    // Load customers if relationship permits
    let customers: Array<{ id: string; customerName: string; companyName?: string | null }> = [];
    if (relCtx.canViewCustomer) {
      try {
        const customerMap = await loadTaskCustomersByTaskIds(db, [taskId]);
        customers = customerMap.get(taskId) || [];
      } catch {
        // Graceful fallback
      }
    }

    // Load board columns for status transition controls
    let boardColumns: Array<{ id: string; name: string; columnKind: string; position: number }> = [];
    if (taskRow.boardId) {
      try {
        boardColumns = await db
          .select({
            id: columns.id,
            name: columns.name,
            columnKind: columns.columnKind,
            position: columns.position,
          })
          .from(columns)
          .where(eq(columns.boardId, taskRow.boardId))
          .orderBy(asc(columns.position));
      } catch {
        // Graceful fallback
      }
    }

    // A collaborator sees a neutral board label and no owner-org identity (Decision E).
    const delegate = isDelegateContext(relCtx);
    return NextResponse.json({
      ok: true,
      task: {
        ...taskRow,
        ...(delegate ? { boardName: DELEGATED_BOARD_LABEL, orgId: null, workspaceId: null } : {}),
        upstreamCustomer,
        isDelegated: relCtx.relationship !== "OWNER",
        delegatedFromOrgName: immediateParentOrgName ?? null,
        delegatedFromWorkspaceName: immediateParentWorkspaceName ?? null,
        assignees,
        customers,
        boardColumns,
      },
      relationship: relCtx.relationship,
      canModifyTask: relCtx.canModifyTask,
      editableFields: [...editableTaskFields(relCtx)],
      canComment: relCtx.canComment,
      canViewCustomer: relCtx.canViewCustomer,
      canViewInternalAssignees: relCtx.canViewInternalAssignees,
      canAccessAttachments: relCtx.canAccessAttachments,
      callerOrgId: relCtx.callerOrgId,
      taskOwnerOrgId: delegate ? null : relCtx.taskOwnerOrgId,
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: formatDbError(e) }, { status: 400 });
  }
}


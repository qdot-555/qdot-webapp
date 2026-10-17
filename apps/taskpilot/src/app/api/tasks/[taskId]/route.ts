import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { boards, columns, tasks, taskAssignees, memberships, invitations, contractorRoster, workspaces } from "@/db/schema";
import { and, asc, eq, isNotNull, inArray } from "drizzle-orm";
import { isTransitionAllowed } from "@/lib/workflow";
import { canWriteInWorkspace, getServerUser, validateWorkspaceAccess } from "@/lib/auth";
import { isCollaboratorRole } from "@/lib/auth/roles";
import { canUserViewTask } from "@/lib/tasks/visibility";
import {
  getTaskRelationshipContext,
  validateAssigneesForRelationship,
  syncAssigneesForRelationship,
  validateCollaboratorTaskMutation,
} from "@/lib/tasks/task-access";
import { loadTaskAssigneesByTaskIds } from "@/lib/tasks/assignees";
import { loadTaskDelegations } from "@/lib/tasks/delegation-tree";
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
import { formatDbError, reindexAfterColumnChange } from "@/lib/tasks/move";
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
  loadAssigneeUserIdsForTask,
  syncTaskAssignees,
  validateTaskAssigneeIds,
} from "@/lib/tasks/assignees";
import { createNotifications } from "@/lib/notifications/create";
import { TASK_ASSIGNEES } from "@/config/task-assignees";
import { logAuditEvent } from "@/lib/audit/log";

const prioritySchema = z.enum(["low", "medium", "high", "urgent"]);
const estimateMinutesSchema = z.number().int().min(0).max(60 * 24 * 365);

// Fields a collaborator may change on a task they can already view.
const COLLABORATOR_ALLOWED_FIELDS = new Set<string>([
  "columnId", // move through the workflow (isTransitionAllowed still applies)
  "assigneeUserIds", // assigning their own team members to the task
  "collaboratorUserIds", // sub-delegation, scoped by the tier logic
  "delegationReason",
  "delegationAttachments",
]);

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
    customerIds: z
      .array(z.string())
      .max(50)
      .optional()
      .transform((ids) =>
        ids?.filter((id) =>
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
        )
      ),
    collaboratorUserIds: z.array(z.string().min(1).max(255)).max(1, "A task can have at most 1 collaborator").optional(),
    dueDate: z.string().nullable().optional(),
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
    const json = await req.json();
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
    const parsed = UpdateBody.parse(json);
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

    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const current = await db
      .select({
        title: tasks.title,
        boardId: tasks.boardId,
        columnId: tasks.columnId,
        workspaceId: tasks.workspaceId,
        orgId: tasks.orgId,
        description: tasks.description,
        completedAt: tasks.completedAt,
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

    let workspace: Awaited<ReturnType<typeof validateWorkspaceAccess>> = null;
    if (effectiveWorkspaceId) {
      workspace = await validateWorkspaceAccess(user.id, effectiveWorkspaceId);
      if (!workspace) {
        const canView = await canUserViewTask(db, { taskId, userId: user.id });
        if (!canView) {
          return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
        }
        workspace = {
          workspaceId: effectiveWorkspaceId,
          workspaceName: "Delegated Workspace",
          role: "collaborator",
          workspaceType: "organization",
          orgId: taskOrgId ?? null,
        };
      }
      if (!workspace) {
        return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
      }
      const isCollaborator = isCollaboratorRole(workspace.role);
      if (isCollaborator) {
        const canView = await canUserViewTask(db, { taskId, userId: user.id, role: workspace.role });
        if (!canView) {
          return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
        }
        const forbidden = Object.entries(parsed)
          .filter(([key, value]) => value !== undefined && !COLLABORATOR_ALLOWED_FIELDS.has(key))
          .map(([key]) => key);
        if (forbidden.length > 0) {
          return NextResponse.json(
            { ok: false, error: `Collaborators cannot modify: ${forbidden.join(", ")}` },
            { status: 403 }
          );
        }
      } else if (!canWriteInWorkspace(workspace.role)) {
        return NextResponse.json({ ok: false, error: "Insufficient permissions" }, { status: 403 });
      } else {
        const canView = await canUserViewTask(db, {
          taskId,
          userId: user.id,
          role: workspace.role,
        });
        if (!canView) {
          return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
        }
      }
    }

    // Use canonical relationship-based authorization for delegation scenarios
    // This replaces the previous org ID comparison check which was inconsistent
    // with the canonical getTaskRelationshipContext() system
    const relCtx = await getTaskRelationshipContext(db, taskId, user.id);
    if (!relCtx) {
      // Null relationship context means task has no orgId or user has no valid membership
      // In either case, deny access for safety
      return NextResponse.json({ ok: false, error: "Task relationship context not found" }, { status: 403 });
    }
    if (relCtx.relationship !== "OWNER") {
      // User is a delegate (DIRECT_DELEGATE or DOWNSTREAM_DELEGATE)
      // Validate field permissions using canonical function
      const mutationCheck = validateCollaboratorTaskMutation(parsed, relCtx);
      if (!mutationCheck.valid) {
        return NextResponse.json(
          { ok: false, error: `Cannot modify: ${mutationCheck.forbiddenField}` },
          { status: 403 }
        );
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

    const oldAssigneeIds = await loadAssigneeUserIdsForTask(db, taskId);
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

    const updateData: {
      columnId: string;
      updatedAt: Date;
      title?: string;
      description?: string | null;
      priority?: "low" | "medium" | "high" | "urgent";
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
    if (dueDate !== undefined) updateData.dueDate = dueDate ? new Date(dueDate) : null;
    if (originalEstimateMinutes !== undefined) {
      updateData.originalEstimateMinutes = originalEstimateMinutes ?? null;
    }
    if (remainingEstimateMinutes !== undefined) {
      updateData.remainingEstimateMinutes = remainingEstimateMinutes ?? null;
    }
    if (toColumnId !== fromColumnId) {
      updateData.completedAt = completedAtForTransition(
        fromColumnKind,
        toColumnKind,
        current[0].completedAt
      );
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

    const needsWriteTx =
      assigneesChanged ||
      shouldRecordDescriptionHistory ||
      customerIds !== undefined;

    let newDescriptionAttachmentIds: string[] = [];
    let newDelegationAttachmentIds: string[] = [];
    let customersSynced: string[] | undefined;

    if (needsWriteTx) {
      await db.transaction(async (tx) => {
        await tx.update(tasks).set(updateData).where(eq(tasks.id, taskId));
        if (customerIds !== undefined) {
          await syncTaskCustomers(tx, taskId, customerIds);
          customersSynced = customerIds;
        }

        if (assigneesChanged) {
          const relCtx = await getTaskRelationshipContext(tx, taskId, user.id);
          if (!relCtx) {
            return NextResponse.json({ ok: false, error: "Task relationship context not found" }, { status: 403 });
          }
          await syncAssigneesForRelationship(tx, taskId, nextAssigneeIds, relCtx);
          if (assigneesChanged) {
            const del = await insertDelegationHistoryWithAttachments(tx, {
              taskId,
              fromAssigneeUserIds: oldAssigneeIds,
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
      await createNotifications(notifs);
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
      await createNotifications(notifs);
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
      await reindexAfterColumnChange({
        boardId,
        taskId,
        fromColumnId,
        toColumnId,
      });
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

    return NextResponse.json({ ok: true, columnId: toColumnId });
  } catch (e) {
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

    if (!isOwner && callerOrgId) {
      const incomingNode = allDelegationNodes.find((n) => n.delegatedToOrgId === callerOrgId);
      if (incomingNode) {
        immediateParentOrgId = incomingNode.delegatedByOrgId;
        immediateParentOrgName = incomingNode.delegatedByOrgName || null;
      } else {
        immediateParentOrgId = relCtx.taskOwnerOrgId;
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

    // Immediate child organizations (active outgoing delegations)
    const immediateChildOrgs = new Map<string, string>();
    for (const node of allDelegationNodes) {
      if (node.status === "active") {
        if (isOwner && node.parentDelegationId === null) {
          immediateChildOrgs.set(node.delegatedToOrgId, node.delegatedToOrgName || "Partner Organization");
        } else if (!isOwner && callerOrgId && node.delegatedByOrgId === callerOrgId) {
          immediateChildOrgs.set(node.delegatedToOrgId, node.delegatedToOrgName || "Partner Organization");
        }
      }
    }

    // Load assignees and filter according to immediate-neighbor visibility rule (Section 8)
    let assignees: Array<{
      userId: string;
      displayName?: string | null;
      email?: string | null;
      avatarUrl?: string | null;
      isUpstreamLocked?: boolean;
      sourceOrgId?: string | null;
      sourceOrgName?: string | null;
    }> = [];

    try {
      const assigneeMap = await loadTaskAssigneesByTaskIds(db, [taskId]);
      const rawAssignees = assigneeMap.get(taskId) || [];

      for (const a of rawAssignees) {
        const aOrgId = a.sourceOrgId || relCtx.taskOwnerOrgId;

        if (callerOrgId && aOrgId === callerOrgId) {
          // Caller's own team: editable
          assignees.push({
            ...a,
            isUpstreamLocked: false,
            sourceOrgName: "My Team",
          });
        } else if (immediateParentOrgId && aOrgId === immediateParentOrgId) {
          // Immediate parent's assignees: visible + locked
          assignees.push({
            ...a,
            isUpstreamLocked: true,
            sourceOrgName: immediateParentOrgName || "Partner",
          });
        } else if (immediateChildOrgs.has(aOrgId)) {
          // Immediate child's assignees: visible + locked
          assignees.push({
            ...a,
            isUpstreamLocked: true,
            sourceOrgName: immediateChildOrgs.get(aOrgId) || "Partner",
          });
        }
        // Assignees from hops further away are not exposed
      }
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

    return NextResponse.json({
      ok: true,
      task: {
        ...taskRow,
        isDelegated: relCtx.relationship !== "OWNER",
        delegatedFromOrgName: immediateParentOrgName ?? null,
        delegatedFromWorkspaceName: immediateParentWorkspaceName ?? null,
        assignees,
        customers,
        boardColumns,
      },
      relationship: relCtx.relationship,
      canModifyTask: relCtx.canModifyTask,
      canComment: relCtx.canComment,
      canViewCustomer: relCtx.canViewCustomer,
      canViewInternalAssignees: relCtx.canViewInternalAssignees,
      canAccessAttachments: relCtx.canAccessAttachments,
      callerOrgId: relCtx.callerOrgId,
      taskOwnerOrgId: relCtx.taskOwnerOrgId,
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: formatDbError(e) }, { status: 400 });
  }
}

